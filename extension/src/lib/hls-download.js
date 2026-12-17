// 未加密 HLS 下载与本地合并。Offscreen 文档与自测页共用同一份生产代码。
import { parseMasterPlaylist, parseMediaPlaylist } from './media.js';

async function fetchChecked(url, what) {
  let r;
  try {
    r = await fetch(url, { credentials: 'include' });
  } catch (e) {
    const err = new Error(`${what}请求失败（可能是跨域权限不足或链接已过期）`);
    err.code = 'FETCH_FAILED';
    throw err;
  }
  if (!r.ok) {
    const err = new Error(`${what}请求失败：HTTP ${r.status}`);
    err.code = 'FETCH_FAILED';
    throw err;
  }
  return r;
}

export async function fetchVariants(url) {
  const text = await (await fetchChecked(url, '播放列表')).text();
  if (!text.includes('#EXT-X-STREAM-INF')) return { variants: [], isMaster: false };
  return { variants: parseMasterPlaylist(text, url), isMaster: true };
}

// 下载并合并一个媒体播放列表（或主列表的最高档位）。
// onProgress(done, total) 可选。返回 { blob, segments, isMp4, duration }。
export async function downloadHls(url, { onProgress } = {}) {
  let text = await (await fetchChecked(url, '播放列表')).text();
  if (text.includes('#EXT-X-STREAM-INF')) {
    const variants = parseMasterPlaylist(text, url);
    if (!variants.length) throw new Error('未找到可用的清晰度档位');
    url = variants[0].url;
    text = await (await fetchChecked(url, '播放列表')).text();
  }
  const { init, segments, duration, isLive } = parseMediaPlaylist(text, url);
  if (!segments.length) throw new Error('播放列表中没有分片');
  if (isLive) throw new Error('这是直播流（无结束标记），录制功能在后续版本提供');

  const buffers = new Array(segments.length);
  let next = 0, done = 0;
  async function worker() {
    while (next < segments.length) {
      const i = next++;
      let lastErr = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          buffers[i] = await (await fetchChecked(segments[i], `分片 ${i + 1}`)).arrayBuffer();
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          if (e.code === 'ENCRYPTED') throw e;
        }
      }
      if (lastErr) throw lastErr;
      done++;
      onProgress?.(done, segments.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, segments.length) }, worker));

  const parts = [];
  if (init) parts.push(await (await fetchChecked(init, '初始化分片')).arrayBuffer());
  parts.push(...buffers);
  const isMp4 = Boolean(init);
  const blob = new Blob(parts, { type: isMp4 ? 'video/mp4' : 'video/mp2t' });
  return { blob, segments: segments.length, isMp4, duration };
}
