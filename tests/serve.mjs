// 本地测试服务器：生成自有测试素材（ffmpeg 合成）并提供测试页。
// 用法：node tests/serve.mjs  然后浏览器打开 http://127.0.0.1:8791/
// 素材生成在 tests/fixtures/（已 gitignore，不入库）。
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fx = join(here, 'fixtures');
mkdirSync(join(fx, 'hls-hi'), { recursive: true });
mkdirSync(join(fx, 'hls-low'), { recursive: true });

function gen(args, out) {
  if (!existsSync(out)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, out]);
}
gen(['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15:duration=6',
     '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
     '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(fx, 'sample.mp4'));
gen(['-f', 'lavfi', '-i', 'sine=frequency=660:duration=3', '-c:a', 'libmp3lame'],
    join(fx, 'sample.mp3'));
gen(['-f', 'lavfi', '-i', 'color=c=0x1463d8:size=800x450', '-frames:v', '1'],
    join(fx, 'sample.png'));
for (const [dir, size, rate] of [['hls-hi', '640x360', '800k'], ['hls-low', '320x180', '300k']]) {
  const out = join(fx, dir, 'index.m3u8');
  if (!existsSync(out)) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=15:duration=6`,
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', rate, '-c:a', 'aac',
      '-g', '30', '-sc_threshold', '0', '-hls_time', '2', '-hls_segment_filename', join(fx, dir, 'seg%d.ts'), out]);
  }
}
writeFileSync(join(fx, 'master.m3u8'), [
  '#EXTM3U', '#EXT-X-VERSION:3',
  '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360', 'hls-hi/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=350000,RESOLUTION=320x180', 'hls-low/index.m3u8', '',
].join('\n'));
writeFileSync(join(fx, 'encrypted.m3u8'), [
  '#EXTM3U', '#EXT-X-KEY:METHOD=AES-128,URI="key.bin"',
  '#EXTINF:2.0,', 'hls-hi/seg0.ts', '#EXT-X-ENDLIST', '',
].join('\n'));

const page = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>免费媒体保存助手测试页</title>
<meta property="og:image" content="/fixtures/sample.png"></head>
<body><h1>测试页（自有合成素材）</h1>
<video controls width="640" src="/fixtures/sample.mp4" poster="/fixtures/sample.png"></video>
<audio controls src="/fixtures/sample.mp3"></audio>
<img src="/fixtures/sample.png" width="400" alt="测试图片">
<p><a href="/fixtures/master.m3u8">HLS 主播放列表（双档位）</a></p>
<p><a href="/fixtures/encrypted.m3u8">加密 HLS（应提示不支持）</a></p>
</body></html>`;

const MIME = { '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.png': 'image/png',
  '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t' };
const port = Number(process.env.PORT || 8791);
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(page);
  }
  if (url.pathname.startsWith('/fixtures/')) {
    const file = join(fx, url.pathname.slice('/fixtures/'.length));
    if (existsSync(file)) {
      res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
      return res.end(readFileSync(file));
    }
  }
  res.statusCode = 404;
  res.end('not found');
}).listen(port, '127.0.0.1', () => {
  console.log(`测试页：http://127.0.0.1:${port}/`);
});
