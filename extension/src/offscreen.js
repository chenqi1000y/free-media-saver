// Offscreen 文档：解析未加密 HLS 并在本地合并分片。
// 只负责生成 Blob 并把 blobUrl 交回 background 下载（Offscreen 无 downloads API）。
import { fetchVariants, downloadHls } from './lib/hls-download.js';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.kind === 'offscreen-revoke') {
    URL.revokeObjectURL(msg.blobUrl);
    return false;
  }
  if (msg.kind === 'offscreen-variants') {
    fetchVariants(msg.url)
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e), code: e?.code }));
    return true;
  }
  if (msg.kind === 'offscreen-hls') {
    downloadHls(msg.url, {
      onProgress: (done, total) => {
        chrome.runtime.sendMessage({ kind: 'hls-progress', done, total }).catch(() => {});
      },
    })
      .then(({ blob, segments, isMp4 }) => {
        sendResponse({ ok: true, blobUrl: URL.createObjectURL(blob), segments, isMp4, size: blob.size });
      })
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e), code: e?.code }));
    return true;
  }
  return false;
});
