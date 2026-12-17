// 纯函数库：分类、文件名、HLS 播放列表解析。无 chrome API 依赖，可单元测试。

export function classifyUrl(url) {
  const u = String(url).split('?')[0].toLowerCase();
  if (u.endsWith('.m3u8')) return 'hls';
  if (u.endsWith('.mpd')) return 'dash';
  if (/\.(mp4|webm|mov|mkv|m4v)$/.test(u)) return 'video';
  if (/\.(mp3|m4a|aac|ogg|wav|flac)$/.test(u)) return 'audio';
  if (/\.(jpe?g|png|webp|gif|avif|bmp)$/.test(u)) return 'image';
  if (/\.(vtt|srt|ass)$/.test(u)) return 'subtitle';
  return null;
}

export function sanitizeFilename(name) {
  const cleaned = String(name || 'media')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80);
  return cleaned || 'media';
}

export function extOf(url, type) {
  const m = String(url).split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
  if (m) return m[1].toLowerCase();
  return { video: 'mp4', audio: 'mp3', image: 'jpg', hls: 'ts', dash: 'mp4', subtitle: 'vtt' }[type] || 'bin';
}

export function suggestFilename(title, item, index = 0) {
  const base = sanitizeFilename(item.label || title || 'media');
  const suffix = index > 0 ? `-${index + 1}` : '';
  return `${base}${suffix}.${extOf(item.url, item.type)}`;
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

// 解析 HLS 主播放列表，返回按码率从高到低排序的档位。
export function parseMasterPlaylist(text, baseUrl) {
  const lines = String(text).split(/\r?\n/);
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
    const bw = Number(lines[i].match(/BANDWIDTH=(\d+)/)?.[1] || 0);
    const res = lines[i].match(/RESOLUTION=([0-9x]+)/)?.[1] || '';
    const codecs = lines[i].match(/CODECS="([^"]+)"/)?.[1] || '';
    const uri = lines.slice(i + 1).find((l) => l.trim() && !l.startsWith('#'));
    if (uri) variants.push({ bandwidth: bw, resolution: res, codecs, url: new URL(uri.trim(), baseUrl).href });
  }
  return variants.sort((a, b) => b.bandwidth - a.bandwidth);
}

export function variantLabel(v) {
  const parts = [];
  if (v.resolution) parts.push(v.resolution.replace('x', '×'));
  if (v.bandwidth) parts.push(`${(v.bandwidth / 1e6).toFixed(1)} Mbps`);
  return parts.join(' · ') || '默认档位';
}

// 解析 HLS 媒体播放列表。加密流直接抛错（合规红线：不解密）。
export function parseMediaPlaylist(text, baseUrl) {
  if (/#EXT-X-KEY:[^\n]*METHOD=(?!NONE\b)/.test(text)) {
    const err = new Error('该流为加密流，本工具不支持，也不做解密');
    err.code = 'ENCRYPTED';
    throw err;
  }
  const segments = [];
  let init = null;
  let duration = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXT-X-MAP:')) {
      const uri = line.match(/URI="([^"]+)"/)?.[1];
      if (uri) init = new URL(uri, baseUrl).href;
    } else if (line.startsWith('#EXTINF:')) {
      duration += Number(line.slice(8).split(',')[0]) || 0;
    } else if (line && !line.startsWith('#')) {
      segments.push(new URL(line, baseUrl).href);
    }
  }
  return { init, segments, duration, isLive: !String(text).includes('#EXT-X-ENDLIST') };
}
