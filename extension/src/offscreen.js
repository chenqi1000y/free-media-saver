// Offscreen 文档：解析未加密 HLS 并在本地合并分片。
// 检测到加密（EXT-X-KEY）直接拒绝，不做任何解密。

async function fetchText(url) {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`播放列表请求失败：HTTP ${r.status}`);
  return r.text();
}

function parseMaster(text, baseUrl) {
  const lines = text.split(/\r?\n/);
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
      const bw = Number(lines[i].match(/BANDWIDTH=(\d+)/)?.[1] || 0);
      const res = lines[i].match(/RESOLUTION=([0-9x]+)/)?.[1] || '';
      const uri = lines.slice(i + 1).find((l) => l && !l.startsWith('#'));
      if (uri) variants.push({ bw, res, url: new URL(uri, baseUrl).href });
    }
  }
  return variants.sort((a, b) => b.bw - a.bw);
}

function parseMedia(text, baseUrl) {
  if (/#EXT-X-KEY:[^\n]*METHOD=(?!NONE)/.test(text)) {
    throw new Error('该流为加密流，本工具不支持，也不做解密');
  }
  const segments = [];
  let init = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#EXT-X-MAP:')) {
      const uri = line.match(/URI="([^"]+)"/)?.[1];
      if (uri) init = new URL(uri, baseUrl).href;
    } else if (line && !line.startsWith('#')) {
      segments.push(new URL(line.trim(), baseUrl).href);
    }
  }
  return { init, segments };
}

async function downloadHls(url, title) {
  let text = await fetchText(url);
  if (text.includes('#EXT-X-STREAM-INF')) {
    const variants = parseMaster(text, url);
    if (!variants.length) throw new Error('未找到可用的清晰度档位');
    // MVP 默认最高码率档位；清晰度选择 UI 在 v0.1 后续迭代接入
    url = variants[0].url;
    text = await fetchText(url);
  }
  const { init, segments } = parseMedia(text, url);
  if (!segments.length) throw new Error('播放列表中没有分片（可能是直播流，暂不支持）');
  const parts = [];
  if (init) parts.push(await (await fetch(init, { credentials: 'include' })).arrayBuffer());
  const CONCURRENCY = 6;
  const buffers = new Array(segments.length);
  let next = 0;
  async function worker() {
    while (next < segments.length) {
      const i = next++;
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch(segments[i], { credentials: 'include' });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          buffers[i] = await r.arrayBuffer();
          lastErr = null;
          break;
        } catch (e) { lastErr = e; }
      }
      if (lastErr) throw new Error(`分片 ${i + 1}/${segments.length} 下载失败：${lastErr.message}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, segments.length) }, worker));
  parts.push(...buffers);
  const isMp4 = Boolean(init);
  const blob = new Blob(parts, { type: isMp4 ? 'video/mp4' : 'video/mp2t' });
  const blobUrl = URL.createObjectURL(blob);
  await chrome.downloads.download({ url: blobUrl, filename: `${title}.${isMp4 ? 'mp4' : 'ts'}` });
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  return { ok: true, segments: segments.length };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.kind !== 'offscreen-hls') return;
  downloadHls(msg.url, msg.title)
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
  return true;
});
