// 页面媒体检测：在用户点击扩展后由 background 注入执行。
// 只读取媒体元素与公开元标签，不读取表单、密码或 Cookie。
(() => {
  const found = new Map();
  const add = (url, type, label) => {
    try {
      const abs = new URL(url, location.href).href;
      if (!/^https?:/.test(abs)) return;
      if (!found.has(abs)) found.set(abs, { url: abs, type, label: label || '' });
    } catch {}
  };
  const classify = (url) => {
    const u = url.split('?')[0].toLowerCase();
    if (u.endsWith('.m3u8')) return 'hls';
    if (u.endsWith('.mpd')) return 'dash';
    if (/\.(mp4|webm|mov|mkv|m4v)$/.test(u)) return 'video';
    if (/\.(mp3|m4a|aac|ogg|wav|flac)$/.test(u)) return 'audio';
    if (/\.(jpe?g|png|webp|gif|avif)$/.test(u)) return 'image';
    if (/\.(vtt|srt)$/.test(u)) return 'subtitle';
    return null;
  };
  document.querySelectorAll('video, audio').forEach((el) => {
    if (el.currentSrc) add(el.currentSrc, el.tagName === 'VIDEO' ? 'video' : 'audio', el.getAttribute('aria-label') || '');
    if (el.poster) add(el.poster, 'image', '封面图');
  });
  document.querySelectorAll('source[src]').forEach((el) => {
    const t = classify(el.src) || (el.type?.startsWith('video') ? 'video' : el.type?.startsWith('audio') ? 'audio' : null);
    if (t) add(el.src, t, '');
  });
  document.querySelectorAll('meta[property="og:video"],meta[property="og:video:url"],meta[property="og:image"]').forEach((el) => {
    const c = el.getAttribute('content');
    if (c) add(c, classify(c) || (el.getAttribute('property').includes('image') ? 'image' : 'video'), '页面元标签');
  });
  document.querySelectorAll('img[src]').forEach((el) => {
    if (el.naturalWidth >= 200) add(el.currentSrc || el.src, 'image', el.alt || '');
  });
  // 页面文本中的媒体直链（通用兜底，不做站点专用解析）
  const html = document.documentElement.innerHTML;
  const re = /https?:\/\/[^"'\\\s<>]+?\.(?:m3u8|mpd|mp4|webm|mov|mp3|m4a)(?:\?[^"'\\\s<>]*)?/gi;
  for (const m of html.matchAll(re)) {
    const t = classify(m[0]);
    if (t) add(m[0], t, '');
    if (found.size >= 200) break;
  }
  return { title: document.title, pageUrl: location.href, items: [...found.values()] };
})();
