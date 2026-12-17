# 测试说明

## 单元测试（纯函数）

```bash
npm test
```

覆盖：URL 分类、文件名清洗、HLS 主/媒体播放列表解析、加密流拒绝、直播识别。

## 本地测试页（手动验收）

```bash
npm run serve
# 浏览器打开 http://127.0.0.1:8791/
```

测试素材由 ffmpeg 本地合成（直链 mp4/mp3/png、双档位 HLS、加密 HLS 样本），
生成在 `tests/fixtures/`，不入库。把 `extension/` 以未打包方式加载到 Chrome 后，
在测试页点扩展图标 → 检测，应看到视频/音频/图片/HLS 列表；
HLS 可选档位保存，加密 HLS 应提示不支持。

## 无头 Chrome 端到端自测

```bash
npm run test:chrome
```

自动加载扩展、打开扩展内自测页，直接调用生产代码
`extension/src/lib/hls-download.js` 对本地服务器做档位解析、
分片合并、进度回调、加密拒绝的端到端校验，输出 SELFTEST:PASS/FAIL。
