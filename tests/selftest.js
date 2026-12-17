// 扩展内自测：由 tests/run-chrome-test.mjs 临时复制进 extension/src/ 运行，跑完删除。
// 直接调用生产代码 lib/hls-download.js 对本地测试服务器做端到端验证。
import { fetchVariants, downloadHls } from './lib/hls-download.js';
import { classifyUrl, parseMediaPlaylist } from './lib/media.js';

const BASE = 'http://127.0.0.1:8791/fixtures';
const results = [];
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);

try {
  check('classify', classifyUrl('https://a.com/v.mp4') === 'video');
  const { variants, isMaster } = await fetchVariants(`${BASE}/master.m3u8`);
  check('variants', isMaster && variants.length === 2, `count=${variants.length}`);
  check('variant-order', variants[0].resolution === '640x360', variants[0]?.resolution);
  let progress = 0;
  const { blob, segments, isMp4 } = await downloadHls(variants[0].url, {
    onProgress: (done) => { progress = done; },
  });
  check('hls-merge', segments >= 2 && blob.size > 10000, `segments=${segments} size=${blob.size} mp4=${isMp4}`);
  check('progress', progress === segments, `${progress}/${segments}`);
  let encryptedRejected = false;
  try {
    parseMediaPlaylist(await (await fetch(`${BASE}/encrypted.m3u8`)).text(), `${BASE}/encrypted.m3u8`);
  } catch (e) { encryptedRejected = e.code === 'ENCRYPTED'; }
  check('encrypted-rejected', encryptedRejected);
} catch (e) {
  results.push(`FAIL exception ${e.message}`);
}
const failed = results.some((r) => r.startsWith('FAIL'));
document.getElementById('out').textContent =
  `SELFTEST:${failed ? 'FAIL' : 'PASS'}\n` + results.join('\n');
