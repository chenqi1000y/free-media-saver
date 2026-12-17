import { variantLabel } from './lib/media.js';

const $ = (s) => document.querySelector(s);
const TYPE_LABEL = { video: '视频', audio: '音频', image: '图片', hls: 'HLS 流', dash: 'DASH 流', subtitle: '字幕' };
let pageTitle = 'media';
let currentItems = [];

function setStatus(text) { $('#status').textContent = text; }

async function refreshQuota() {
  try {
    const q = await send({ kind: 'quota-status' });
    $('#quota').textContent = q.premium
      ? `会员不限次数（到期 ${new Date(q.premiumUntil).toLocaleDateString()}）`
      : `今日免费剩余 ${q.left}/${q.limit} 次`;
    if (!q.premium && q.left <= 0) $('#pay').hidden = false;
  } catch {}
}

function handleSaveError(e) {
  if (e.code === 'QUOTA_EXCEEDED') {
    $('#pay').hidden = false;
    setStatus(e.message + '，扫码开通或明天再来。');
  } else {
    setStatus(`保存失败：${e.message}`);
  }
  refreshQuota();
}

async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (!res?.ok) {
    const err = new Error(res?.error || '操作失败');
    err.code = res?.code;
    throw err;
  }
  return res;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.kind === 'hls-progress') {
    setStatus(`正在本地合并 HLS 分片：${msg.done}/${msg.total}（${Math.round((msg.done / msg.total) * 100)}%），关掉弹窗也不中断。`);
  }
});

// 保存 HLS 前按需申请主机权限：先只申请播放列表所在站点，
// 分片在其他 CDN 且失败时，再由用户确认申请全部站点。
async function ensureHostPermission(url, broad = false) {
  const origins = broad ? ['https://*/*', 'http://*/*'] : [new URL(url).origin + '/*'];
  const granted = await chrome.permissions.request({ origins });
  if (!granted) throw new Error('未授予站点访问权限，无法拉取流分片');
}

async function saveHls(item, variantUrl, broad = false) {
  await ensureHostPermission(item.url, broad);
  setStatus('正在本地合并 HLS 分片，请稍候…');
  try {
    await send({ kind: 'save-hls', url: variantUrl || item.url, title: pageTitle });
    setStatus('合并完成，已开始保存，请在浏览器下载列表查看。'); refreshQuota();
  } catch (e) {
    if (e.code === 'FETCH_FAILED' && !broad) {
      setStatus('分片可能在其他 CDN 域名。点「保存」重试时将申请全部站点权限（仅用于拉取你选择保存的流）。');
      item._needBroad = true;
      return;
    }
    throw e;
  }
}

function render(items) {
  currentItems = items;
  const list = $('#list');
  list.innerHTML = '';
  const images = items.filter((i) => i.type === 'image');
  $('#batch').hidden = images.length < 2;
  items.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'item';
    const head = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = TYPE_LABEL[item.type] || item.type;
    head.append(badge, document.createTextNode(item.label || ''));
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = item.url;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const save = document.createElement('button');
    save.className = 'primary';
    save.textContent = item.type === 'dash' ? 'DASH 合并待 v0.2' : '保存';
    save.disabled = item.type === 'dash';
    const qualityBox = document.createElement('div');
    save.onclick = async () => {
      save.disabled = true;
      try {
        if (item.type === 'hls') {
          await ensureHostPermission(item.url, Boolean(item._needBroad));
          const { variants, isMaster } = await send({ kind: 'hls-variants', url: item.url });
          if (isMaster && variants.length > 1 && !item._needBroad) {
            qualityBox.className = 'quality';
            qualityBox.innerHTML = '';
            const select = document.createElement('select');
            variants.forEach((v, vi) => {
              const opt = document.createElement('option');
              opt.value = v.url;
              opt.textContent = variantLabel(v) + (vi === 0 ? '（最高）' : '');
              select.append(opt);
            });
            const confirm = document.createElement('button');
            confirm.textContent = '保存此档位';
            confirm.onclick = async () => {
              confirm.disabled = true;
              try { await saveHls(item, select.value, Boolean(item._needBroad)); }
              catch (e) { handleSaveError(e); }
              finally { confirm.disabled = false; }
            };
            qualityBox.append(select, confirm);
            setStatus(`检测到 ${variants.length} 个清晰度档位，选择后保存。`);
          } else {
            await saveHls(item, variants[0]?.url, Boolean(item._needBroad));
          }
        } else {
          await send({ kind: 'save-direct', item, title: pageTitle, index });
          setStatus('已开始保存，请在浏览器下载列表查看。'); refreshQuota();
        }
      } catch (e) {
        handleSaveError(e);
      } finally {
        save.disabled = false;
      }
    };
    const copy = document.createElement('button');
    copy.textContent = '复制直链';
    copy.onclick = async () => {
      await navigator.clipboard.writeText(item.url);
      setStatus('直链已复制。');
    };
    actions.append(save, copy);
    li.append(head, url, actions, qualityBox);
    list.append(li);
  });
}

$('#save-images').onclick = async () => {
  const images = currentItems.filter((i) => i.type === 'image');
  try {
    const { count } = await send({ kind: 'save-batch', items: images, title: pageTitle });
    setStatus(`已开始批量保存 ${count} 张图片。`);
  } catch (e) {
    setStatus(`批量保存失败：${e.message}`);
  }
};

$('#detect').onclick = async () => {
  const btn = $('#detect');
  btn.disabled = true;
  setStatus('正在检测当前页…');
  try {
    const { result } = await send({ kind: 'detect' });
    pageTitle = result.title || 'media';
    if (!result.items.length) {
      render([]);
      setStatus(result.blobCount
        ? '只检测到 blob 播放流（常见于加密/DRM 站点），本工具不支持。'
        : '未检测到可保存媒体。先播放视频再重试；加密/DRM 流不受支持。');
    } else {
      render(result.items);
      setStatus(`检测到 ${result.items.length} 项，选择要保存的内容。`);
    }
  } catch (e) {
    setStatus(`检测失败：${e.message}。商店页、浏览器内部页无法检测。`);
  } finally {
    btn.disabled = false;
  }
};

let recording = false;
let recordTitle = '录播';
async function refreshRecord() {
  try {
    const { recording: r } = await send({ kind: 'record-status' });
    recording = r;
    const btn = $('#record');
    btn.textContent = r ? '停止录播并保存' : '录播当前标签页';
    btn.classList.toggle('recording', r);
  } catch {}
}
$('#record').onclick = async () => {
  const btn = $('#record');
  btn.disabled = true;
  try {
    if (!recording) {
      const res = await send({ kind: 'record-start' });
      recordTitle = res.title || pageTitle;
      setStatus('录播中…保持标签页打开，点「停止录播并保存」结束。');
    } else {
      setStatus('正在生成录播文件…');
      await send({ kind: 'record-stop', title: recordTitle });
      setStatus('录播已保存，请在浏览器下载列表查看。');
      refreshQuota();
    }
  } catch (e) {
    handleSaveError(e);
  } finally {
    btn.disabled = false;
    refreshRecord();
  }
};
$('#activate').onclick = async () => {
  try {
    const { premiumUntil } = await send({ kind: 'activate', code: $('#code').value });
    $('#pay').hidden = true;
    setStatus(`激活成功，会员到期 ${new Date(premiumUntil).toLocaleDateString()}，不限次数。`);
    refreshQuota();
  } catch (e) {
    setStatus(`激活失败：${e.message}`);
  }
};
refreshQuota();
refreshRecord();
