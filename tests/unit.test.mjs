import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyUrl, sanitizeFilename, suggestFilename,
  parseMasterPlaylist, parseMediaPlaylist, variantLabel,
} from '../extension/src/lib/media.js';

test('classifyUrl 按扩展名分类', () => {
  assert.equal(classifyUrl('https://a.com/v.mp4?x=1'), 'video');
  assert.equal(classifyUrl('https://a.com/live.m3u8'), 'hls');
  assert.equal(classifyUrl('https://a.com/manifest.mpd'), 'dash');
  assert.equal(classifyUrl('https://a.com/song.m4a'), 'audio');
  assert.equal(classifyUrl('https://a.com/pic.webp'), 'image');
  assert.equal(classifyUrl('https://a.com/sub.vtt'), 'subtitle');
  assert.equal(classifyUrl('https://a.com/page.html'), null);
});

test('sanitizeFilename 清洗非法字符', () => {
  assert.equal(sanitizeFilename('a/b:c*d?e'), 'a b c d e');
  assert.equal(sanitizeFilename(''), 'media');
  assert.equal(sanitizeFilename('  标题  '), '标题');
});

test('suggestFilename 带序号与扩展名', () => {
  assert.equal(
    suggestFilename('我的视频', { url: 'https://a.com/x', type: 'video', label: '' }, 1),
    '我的视频-2.mp4',
  );
});

test('parseMasterPlaylist 解析并按码率排序', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
    'low/index.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720',
    'hi/index.m3u8',
  ].join('\n');
  const v = parseMasterPlaylist(text, 'https://cdn.example.com/master.m3u8');
  assert.equal(v.length, 2);
  assert.equal(v[0].resolution, '1280x720');
  assert.equal(v[0].url, 'https://cdn.example.com/hi/index.m3u8');
  assert.match(variantLabel(v[0]), /1280×720/);
});

test('parseMediaPlaylist 解析分片、时长与 fMP4 初始化段', () => {
  const text = [
    '#EXTM3U', '#EXT-X-VERSION:7',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXTINF:4.0,', 'seg1.m4s',
    '#EXTINF:4.0,', 'seg2.m4s',
    '#EXT-X-ENDLIST',
  ].join('\n');
  const r = parseMediaPlaylist(text, 'https://cdn.example.com/v/index.m3u8');
  assert.equal(r.init, 'https://cdn.example.com/v/init.mp4');
  assert.equal(r.segments.length, 2);
  assert.equal(r.duration, 8);
  assert.equal(r.isLive, false);
});

test('parseMediaPlaylist 拒绝加密流', () => {
  const text = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:4,\nseg.ts\n#EXT-X-ENDLIST';
  assert.throws(
    () => parseMediaPlaylist(text, 'https://a.com/index.m3u8'),
    (e) => e.code === 'ENCRYPTED',
  );
});

test('parseMediaPlaylist 识别直播流', () => {
  const r = parseMediaPlaylist('#EXTM3U\n#EXTINF:4,\nseg.ts', 'https://a.com/live.m3u8');
  assert.equal(r.isLive, true);
});
