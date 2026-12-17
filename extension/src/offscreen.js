// Offscreen 文档：解析未加密 HLS 并在本地合并分片。
// 只负责生成 Blob 并把 blobUrl 交回 background 下载（Offscreen 无 downloads API）。
import { fetchVariants, downloadHls } from './lib/hls-download.js';

let recorder = null;
let recordChunks = [];
let recordStream = null;

async function startRecording(streamId) {
  if (recorder) throw new Error('已在录制中');
  recordStream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
    video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
  });
  // 录制时保持标签页声音可听
  const ctx = new AudioContext();
  ctx.createMediaStreamSource(recordStream).connect(ctx.destination);
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((m) => MediaRecorder.isTypeSupported(m));
  recorder = new MediaRecorder(recordStream, mime ? { mimeType: mime } : undefined);
  recordChunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) recordChunks.push(e.data); };
  recorder.start(1000);
}

function stopRecording() {
  return new Promise((resolve, reject) => {
    if (!recorder) return reject(new Error('当前没有在录制'));
    recorder.onstop = () => {
      const blob = new Blob(recordChunks, { type: 'video/webm' });
      recordStream?.getTracks().forEach((t) => t.stop());
      recorder = null; recordChunks = []; recordStream = null;
      resolve({ blobUrl: URL.createObjectURL(blob), size: blob.size });
    };
    recorder.stop();
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.kind === 'offscreen-record-start') {
    startRecording(msg.streamId)
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }
  if (msg.kind === 'offscreen-record-stop') {
    stopRecording()
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }
  if (msg.kind === 'offscreen-record-status') {
    sendResponse({ ok: true, recording: Boolean(recorder) });
    return false;
  }
  if (msg.kind === 'offscreen-revoke') {
    URL.revokeObjectURL(msg.blobUrl);
    return false;
  }
  if (msg.kind === 'offscreen-variants') {
    fetchVariants(msg.url)
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e), code: e?.code }));
    return true;
  }
  if (msg.kind === 'offscreen-hls') {
    downloadHls(msg.url, {
      onProgress: (done, total) => {
        chrome.runtime.sendMessage({ kind: 'hls-progress', done, total }).catch(() => {});
      },
    })
      .then(({ blob, segments, isMp4 }) => {
        sendResponse({ ok: true, blobUrl: URL.createObjectURL(blob), segments, isMp4, size: blob.size });
      })
      .catch((e) => sendResponse({ ok: false, error: String(e?.message || e), code: e?.code }));
    return true;
  }
  return false;
});
