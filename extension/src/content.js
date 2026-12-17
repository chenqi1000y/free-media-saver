// 页面媒体检测：在用户点击扩展后由 background 注入执行。
// 只读取媒体元素、公开元标签与媒体直链，不读取表单、密码或 Cookie。
(() => {
  const found = new Map();
  let blobCount = 0;
  const add = (url, type, label) => {
    if (!url) return;
    if (String(url).startsWith('blob:')) { blobCount++; return; }
    try {
      const abs = new URL(url, location.href).href;
      if (!/^https?:/.test(abs)) return;
      const prev = found.get(abs);
      if (!prev) found.set(abs, { url: abs, type, label: label || '' });
      else if (!prev.label && label) prev.label = label;
    } catch {}
  };
  const classify = (url) => {
    const u = String(url).split('?')[0].toLowerCase();
    if (u.endsWith('.m3u8')) return 'hls';
    if (u.endsWith('.mpd')) return 'dash';
    if (/\.(mp4|webm|mov|mkv|m4v)$/.test(u)) return 'video';
    if (/\.(mp3|m4a|aac|ogg|wav|flac)$/.test(u)) return 'audio';
    if (/\.(jpe?g|png|webp|gif|avif|bmp)$/.test(u)) return 'image';
    if (/\.(vtt|srt|ass)$/.test(u)) return 'subtitle';
    return null;
  };

  document.querySelectorAll('video, audio').forEach((el) => {
    const type = el.tagName === 'VIDEO' ? 'video' : 'audio';
    if (el.currentSrc) add(el.currentSrc, classify(el.currentSrc) || type, el.getAttribute('aria-label') || '');
    if (el.poster) add(el.poster, 'image', '封面图');
    el.querySelectorAll('track[src]').forEach((t) => add(t.src, 'subtitle', t.label || t.srclang || '字幕'));
  });
  document.querySelectorAll('source[src]').forEach((el) => {
    const t = classify(el.src) || (el.type?.startsWith('video') ? 'video' : el.type?.startsWith('audio') ? 'audio' : null);
    if (t) add(el.src, t, '');
  });
  document.querySelectorAll('meta[property^="og:video"],meta[property="og:image"],meta[name="twitter:image"]').forEach((el) => {
    const c = el.getAttribute('content');
    if (c) add(c, classify(c) || (el.getAttribute('property')?.includes('image') || el.getAttribute('name')?.includes('image') ? 'image' : 'video'), '页面元标签');
  });
  document.querySelectorAll('img').forEach((el) => {
    const src = el.currentSrc || el.src;
    if (src && (el.naturalWidth >= 200 || classify(src) === 'image')) add(src, 'image', el.alt || '');
  });
  document.querySelectorAll('a[href]').forEach((el) => {
    const t = classify(el.href);
    if (t) add(el.href, t, (el.textContent || '').trim().slice(0, 40));
  });
  // 页面源码中的媒体直链（通用兜底，不做站点专用解析）；限制扫描长度防大页面卡顿
  const html = document.documentElement.innerHTML.slice(0, 2_000_000);
  const re = /https?:\/\/[^"'\\\s<>]+?\.(?:m3u8|mpd|mp4|webm|mov|mp3|m4a|vtt|srt)(?:\?[^"'\\\s<>]*)?/gi;
  for (const m of html.matchAll(re)) {
    const t = classify(m[0]);
    if (t) add(m[0], t, '');
    if (found.size >= 200) break;
  }
  const order = { hls: 0, video: 1, dash: 2, audio: 3, subtitle: 4, image: 5 };
  const items = [...found.values()].sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
  return { title: document.title, pageUrl: location.href, items, blobCount };
})();
