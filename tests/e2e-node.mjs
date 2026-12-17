// Node 端到端测试：用生产代码 lib/hls-download.js 对本地测试服务器
// 做档位解析、分片合并、加密拒绝，并用 ffprobe 校验合并文件可解码。
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchVariants, downloadHls } from '../extension/src/lib/hls-download.js';
import { parseMediaPlaylist } from '../extension/src/lib/media.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'http://127.0.0.1:8791/fixtures';
const server = spawn('node', [join(root, 'tests/serve.mjs')], { stdio: 'pipe' });
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  if (!cond) failures++;
};
try {
  await new Promise((r) => setTimeout(r, 3000));
  const { variants, isMaster } = await fetchVariants(`${BASE}/master.m3u8`);
  check('档位解析', isMaster && variants.length === 2, `count=${variants.length}`);
  check('档位排序', variants[0].resolution === '640x360', variants[0]?.resolution);
  let progress = 0;
  const { blob, segments } = await downloadHls(variants[0].url, {
    onProgress: (done) => { progress = done; },
  });
  check('HLS 合并', segments >= 2 && blob.size > 10000, `segments=${segments} size=${blob.size}`);
  check('进度回调', progress === segments, `${progress}/${segments}`);
  const out = join(mkdtempSync(join(tmpdir(), 'fms-')), 'merged.ts');
  writeFileSync(out, Buffer.from(await blob.arrayBuffer()));
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'csv=p=0', out], { encoding: 'utf-8' }).trim();
  check('合并文件可解码', Number(probe) > 4, `duration=${probe}s`);
  let rejected = false;
  try {
    parseMediaPlaylist(await (await fetch(`${BASE}/encrypted.m3u8`)).text(), `${BASE}/encrypted.m3u8`);
  } catch (e) { rejected = e.code === 'ENCRYPTED'; }
  check('加密流拒绝', rejected);
} catch (e) {
  console.log('FAIL 异常', e.message);
  failures++;
} finally {
  server.kill();
}
console.log(failures ? `E2E:FAIL (${failures})` : 'E2E:PASS');
process.exitCode = failures ? 1 : 0;
