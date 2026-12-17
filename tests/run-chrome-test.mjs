// 无头 Chrome 端到端自测：加载未打包扩展，打开扩展内自测页，校验生产代码。
// 用法：node tests/run-chrome-test.mjs（需要本机有 Chrome/Chromium，或用 CHROME_BIN 指定）
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = join(root, 'extension');
const chromeBin = process.env.CHROME_BIN
  || ['/opt/meta-chromium/chrome', 'google-chrome', 'chromium', 'chromium-browser']
    .find((c) => c.startsWith('/') ? existsSync(c) : true);

// 未打包扩展 ID：对扩展目录绝对路径做 SHA256，取前 16 字节映射到 a-p
function unpackedId(path) {
  const hash = createHash('sha256').update(path).digest();
  return [...hash.subarray(0, 16)].map((b) => String.fromCharCode(97 + (b >> 4)) + String.fromCharCode(97 + (b & 15))).join('');
}

async function main() {
const server = spawn('node', [join(root, 'tests/serve.mjs')], { stdio: 'pipe' });
const copied = [];
try {
  await new Promise((r) => setTimeout(r, 2500));
  for (const f of ['selftest.html', 'selftest.js']) {
    copyFileSync(join(root, 'tests', f), join(extDir, 'src', f));
    copied.push(join(extDir, 'src', f));
  }
  const id = unpackedId(extDir);
  const url = `chrome-extension://${id}/src/selftest.html`;
  console.log('扩展 ID:', id);
  let dom;
  try {
    dom = execFileSync(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-gpu',
    `--load-extension=${extDir}`,
    '--virtual-time-budget=20000', '--dump-dom', url,
    ], { encoding: 'utf-8', timeout: 60000 });
  } catch (e) {
    console.log('Chrome 启动失败（本机浏览器策略或未安装普通版 Chrome）：', String(e.stderr || e.message).trim().split('\n')[0]);
    console.log('请在装有普通版 Chrome 的电脑上运行，或用 CHROME_BIN 指定 Chrome 路径。');
    process.exitCode = 2;
    return;
  }
  const m = dom.match(/SELFTEST:(PASS|FAIL)[\s\S]*?<\/pre>/);
  console.log(m ? m[0].replace(/<\/pre>/, '') : dom.slice(0, 2000));
  process.exitCode = m && m[1] === 'PASS' ? 0 : 1;
} finally {
  copied.forEach((f) => rmSync(f, { force: true }));
  server.kill();
}
}
main();
