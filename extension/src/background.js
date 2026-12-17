// Background Service Worker：消息路由与直链下载调度。
// 长任务（HLS 合并）交给 Offscreen 文档，避免 Service Worker 被回收中断。

const sanitize = (name) =>
  (name || 'media').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'media';

const extOf = (url, type) => {
  const m = url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
  if (m) return m[1].toLowerCase();
  return { video: 'mp4', audio: 'mp3', image: 'jpg', hls: 'ts', dash: 'mp4', subtitle: 'vtt' }[type] || 'bin';
};

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: 'src/offscreen.html',
    reasons: ['BLOBS'],
    justification: '在本地合并未加密 HLS 分片并生成可保存文件',
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.kind === 'detect') {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) throw new Error('没有可检测的当前标签页');
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['src/content.js'],
        });
        sendResponse({ ok: true, result });
      } else if (msg.kind === 'save-direct') {
        const filename = `${sanitize(msg.title)}.${extOf(msg.url, msg.type)}`;
        const id = await chrome.downloads.download({ url: msg.url, filename, saveAs: false });
        sendResponse({ ok: true, downloadId: id });
      } else if (msg.kind === 'save-hls') {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({ kind: 'offscreen-hls', url: msg.url, title: sanitize(msg.title) });
        sendResponse(res);
      } else {
        sendResponse({ ok: false, error: '未知消息' });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e?.message || e) });
    }
  })();
  return true;
});
