// Background Service Worker：消息路由、直链下载调度、HLS 任务协调。
// 长任务（HLS 拉分片合并）在 Offscreen 文档执行，避免 Service Worker 被回收中断。
import { sanitizeFilename, suggestFilename } from './lib/media.js';
import { FREE_DAILY_LIMIT, normalizeState, remaining, recordUse, isPremium, checkActivationCode } from './lib/quota.js';
import { PAYMENT } from './lib/config.js';

async function getQuota() {
  const { fms_quota, fms_license } = await chrome.storage.local.get(['fms_quota', 'fms_license']);
  return { state: normalizeState(fms_quota), license: fms_license || null };
}

// 保存前额度检查；通过则扣次并返回新状态，超额抛 QUOTA_EXCEEDED
async function consumeQuota(cost = 1) {
  const { state, license } = await getQuota();
  if (remaining(state, license) < cost) {
    const err = new Error(`今日免费 ${FREE_DAILY_LIMIT} 次已用完，开通会员后不限次数`);
    err.code = 'QUOTA_EXCEEDED';
    throw err;
  }
  if (!isPremium(license)) {
    await chrome.storage.local.set({ fms_quota: recordUse(state, cost) });
  }
}

const pendingBlobs = new Map(); // downloadId -> blobUrl

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: 'src/offscreen.html',
    reasons: ['BLOBS'],
    justification: '在本地合并未加密 HLS 分片并生成可保存文件',
  });
}

async function setBadge(text) {
  try { await chrome.action.setBadgeText({ text }); } catch {}
}

chrome.downloads.onChanged.addListener(async (delta) => {
  const state = delta.state?.current;
  if (state !== 'complete' && state !== 'interrupted') return;
  const blobUrl = pendingBlobs.get(delta.id);
  if (blobUrl) {
    pendingBlobs.delete(delta.id);
    try { await chrome.runtime.sendMessage({ kind: 'offscreen-revoke', blobUrl }); } catch {}
  }
  await setBadge(state === 'complete' ? '✓' : '!');
  setTimeout(() => setBadge(''), 4000);
});

async function handle(msg) {
  switch (msg.kind) {
    case 'detect': {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('没有可检测的当前标签页');
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['src/content.js'],
      });
      if (!result) throw new Error('检测脚本无返回，请刷新页面后重试');
      return { ok: true, result };
    }
    case 'quota-status': {
      const { state, license } = await getQuota();
      const left = remaining(state, license);
      return { ok: true, premium: isPremium(license), premiumUntil: license?.premiumUntil || null,
               used: state.count, limit: FREE_DAILY_LIMIT, left: left === Infinity ? null : left };
    }
    case 'activate': {
      let premiumUntil = null;
      if (PAYMENT.licenseApiUrl) {
        const r = await fetch(PAYMENT.licenseApiUrl, { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: msg.code }) });
        const data = await r.json().catch(() => ({}));
        if (!data.ok) throw new Error(data.error || '激活码无效或已使用');
        premiumUntil = data.premiumUntil;
      } else if (checkActivationCode(msg.code)) {
        premiumUntil = Date.now() + 30 * 24 * 3600 * 1000;
      } else {
        throw new Error('激活码无效，请核对后重试');
      }
      await chrome.storage.local.set({ fms_license: { premiumUntil } });
      return { ok: true, premiumUntil };
    }
    case 'save-direct': {
      await consumeQuota(1);
      const filename = suggestFilename(msg.title, msg.item, msg.index || 0);
      const downloadId = await chrome.downloads.download({
        url: msg.item.url, filename, saveAs: false, conflictAction: 'uniquify',
      });
      return { ok: true, downloadId };
    }
    case 'save-batch': {
      await consumeQuota(msg.items.length);
      const ids = [];
      for (let i = 0; i < msg.items.length; i++) {
        ids.push(await chrome.downloads.download({
          url: msg.items[i].url,
          filename: suggestFilename(msg.title, msg.items[i], i),
          saveAs: false, conflictAction: 'uniquify',
        }));
      }
      return { ok: true, count: ids.length };
    }
    case 'hls-variants': {
      await ensureOffscreen();
      return chrome.runtime.sendMessage({ kind: 'offscreen-variants', url: msg.url });
    }
    case 'save-hls': {
      await consumeQuota(1);
      await ensureOffscreen();
      await setBadge('…');
      const res = await chrome.runtime.sendMessage({ kind: 'offscreen-hls', url: msg.url });
      if (!res?.ok) { await setBadge(''); return res; }
      const filename = `${sanitizeFilename(msg.title)}.${res.isMp4 ? 'mp4' : 'ts'}`;
      const downloadId = await chrome.downloads.download({
        url: res.blobUrl, filename, saveAs: false, conflictAction: 'uniquify',
      });
      pendingBlobs.set(downloadId, res.blobUrl);
      return { ok: true, downloadId, segments: res.segments };
    }
    case 'record-start': {
      await consumeQuota(1);
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error('没有可录制的当前标签页');
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      await ensureOffscreen();
      const res = await chrome.runtime.sendMessage({ kind: 'offscreen-record-start', streamId });
      if (!res?.ok) return res;
      await setBadge('REC');
      return { ok: true, title: tab.title || '录播' };
    }
    case 'record-stop': {
      await ensureOffscreen();
      const res = await chrome.runtime.sendMessage({ kind: 'offscreen-record-stop' });
      await setBadge('');
      if (!res?.ok) return res;
      const filename = `${sanitizeFilename(msg.title || '录播')}.webm`;
      const downloadId = await chrome.downloads.download({
        url: res.blobUrl, filename, saveAs: false, conflictAction: 'uniquify',
      });
      pendingBlobs.set(downloadId, res.blobUrl);
      return { ok: true, downloadId, size: res.size };
    }
    case 'record-status': {
      const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
      if (!contexts.length) return { ok: true, recording: false };
      return chrome.runtime.sendMessage({ kind: 'offscreen-record-status' });
    }
    default:
      return { ok: false, error: '未知消息' };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.kind === 'hls-progress') {
    setBadge(`${Math.round((msg.done / msg.total) * 100)}%`);
    return false;
  }
  if (msg.kind?.startsWith('offscreen-')) return false; // 交给 Offscreen 文档处理
  handle(msg)
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e?.message || e), code: e?.code }));
  return true;
});
