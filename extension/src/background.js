// Background Service Worker：消息路由、直链下载调度、HLS 任务协调。
// 长任务（HLS 拉分片合并）在 Offscreen 文档执行，避免 Service Worker 被回收中断。
import { sanitizeFilename, suggestFilename } from './lib/media.js';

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
    case 'save-direct': {
      const filename = suggestFilename(msg.title, msg.item, msg.index || 0);
      const downloadId = await chrome.downloads.download({
        url: msg.item.url, filename, saveAs: false, conflictAction: 'uniquify',
      });
      return { ok: true, downloadId };
    }
    case 'save-batch': {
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
