const $ = (s) => document.querySelector(s);
const TYPE_LABEL = { video: '视频', audio: '音频', image: '图片', hls: 'HLS 流', dash: 'DASH 流', subtitle: '字幕' };
let pageTitle = 'media';

function setStatus(text) { $('#status').textContent = text; }

async function send(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (!res?.ok) throw new Error(res?.error || '操作失败');
  return res;
}

function render(items) {
  const list = $('#list');
  list.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'item';
    const head = document.createElement('div');
    head.innerHTML = `<span class="badge">${TYPE_LABEL[item.type] || item.type}</span>${item.label || ''}`;
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = item.url;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const save = document.createElement('button');
    save.className = 'primary';
    save.textContent = item.type === 'dash' ? '暂不支持合并' : '保存';
    save.disabled = item.type === 'dash';
    save.onclick = async () => {
      save.disabled = true;
      setStatus(item.type === 'hls' ? '正在本地合并 HLS 分片，请稍候…' : '正在保存…');
      try {
        if (item.type === 'hls') {
          // 跨域拉分片需要主机权限，按需请求并说明用途
          const origin = new URL(item.url).origin + '/*';
          const granted = await chrome.permissions.request({ origins: [origin] });
          if (!granted) throw new Error('未授予该站点访问权限，无法拉取分片');
          await send({ kind: 'save-hls', url: item.url, title: pageTitle });
        } else {
          await send({ kind: 'save-direct', url: item.url, type: item.type, title: pageTitle });
        }
        setStatus('已开始保存，请在浏览器下载列表查看。');
      } catch (e) {
        setStatus(`保存失败：${e.message}`);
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
    li.append(head, url, actions);
    list.append(li);
  }
}

$('#detect').onclick = async () => {
  const btn = $('#detect');
  btn.disabled = true;
  setStatus('正在检测当前页…');
  try {
    const { result } = await send({ kind: 'detect' });
    pageTitle = result.title || 'media';
    if (!result.items.length) {
      render([]);
      setStatus('未检测到可保存媒体。先播放视频再重试；加密/DRM 流不受支持。');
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
