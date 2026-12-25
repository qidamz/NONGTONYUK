import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectStreamFormat,
  extractCategories,
  filterChannels,
  isValidStreamUrl,
  parseM3U,
} from './m3uParser';

test('detectStreamFormat identifies HLS, TS, UDP, and MP4 accurately', () => {
  assert.equal(detectStreamFormat('https://live.rctiplus.id/rctiplus/inews_720p.m3u8'), 'HLS');
  assert.equal(detectStreamFormat('http://202.80.222.130/000001/2/ch1/index.m3u8?virtualDomain=000001.live_hls.zte.com'), 'HLS');
  assert.equal(detectStreamFormat('https://cdn-livetv1.metube.id/hls/jaktv_480/536549.ts'), 'TS');
  assert.equal(detectStreamFormat('http://23.237.22.82:8086/udp/127.0.0.1:56063'), 'UDP');
  assert.equal(detectStreamFormat('http://example.com/stream/movie.mp4'), 'MP4');
});

test('isValidStreamUrl rejects image junk and nested get.php playlist endpoints', () => {
  assert.equal(isValidStreamUrl('http://oi65.tinypic.com/vwq45x.jpg"'), false);
  assert.equal(isValidStreamUrl('http://www.example.com/logo.png'), false);
  assert.equal(
    isValidStreamUrl('http://ipx6.streamstorm.to:8005/get.php?username=tmp-test&password=tmp-test1&type=m3u'),
    false
  );
  assert.equal(isValidStreamUrl('javascript:alert(1)'), false);
  assert.equal(isValidStreamUrl('https://live.cnnindonesia.com/livecnn/smil:cnntv.smil/playlist.m3u8'), true);
});

test('parseM3U cleans messy real-world EXTINF lines and deduplicates URLs', () => {
  const sample = `#EXTM3U
#EXTINF:-1,INEWS+ https://live.rctiplus.id/rctiplus/inews_720p.m3u8
https://live.rctiplus.id/rctiplus/inews_720p.m3u8
#EXTINF:-1,group-title="LOKAL"MNCTV http://id6.indostreamingtv.com/live/mnctv/index.m3u8
http://id6.indostreamingtv.com/live/mnctv/index.m3u8
#EXTINF:-1,tvg-logo=""Discovery ID
http://80.80.160.168/live/5/500000/live.m3u8
#EXTINF:-1,O FHD#EXTINF:0 group-title="NEWS"ABC NEWS
http://live.field59.com/wwsb/ngrp:wwsb1_all/playlist.m3u8
#EXTINF:-1,INEWS DUP
https://live.rctiplus.id/rctiplus/inews_720p.m3u8
#EXTINF:-1,http://oi65.tinypic.com/vwq45x.jpg"
http://oi65.tinypic.com/vwq45x.jpg"
#EXTINF:-1,Unknown 17
http://ipx6.streamstorm.to:8005/get.php?username=tmp-test&password=tmp-test1&type=m3u
#EXTINF:-1 tvg-logo="https://example.com/logo.png" group-title="SPORTS",BEIN SPORTS 1
https://example.com/live/bein1.m3u8`;

  const parsed = parseM3U(sample, 'local', 'IPTV Lokal Campur');
  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].name, 'INEWS+');
  assert.equal(parsed[0].group, 'TV Lokal');

  assert.equal(parsed[1].name, 'MNCTV');
  assert.equal(parsed[1].group, 'TV Lokal');

  assert.equal(parsed[2].name, 'Discovery ID');
  assert.equal(parsed[2].group, 'Dokumenter');

  assert.equal(parsed[3].name, 'ABC NEWS');
  assert.equal(parsed[3].group, 'Berita');

  assert.equal(parsed[4].name, 'BEIN SPORTS 1');
  assert.equal(parsed[4].group, 'Olahraga');
  assert.equal(parsed[4].logo, 'https://example.com/logo.png');
});

test('parseM3U handles the actual attached IPTV_Lokal_Campur m3u file cleanly', () => {
  const m3uPath = path.resolve(process.cwd(), 'public/assets/aistudio/IPTV_Lokal_Campur_edf39181.m3u');
  const raw = fs.readFileSync(m3uPath, 'utf-8');
  const channels = parseM3U(raw, 'local', 'IPTV Lokal Campur');
  assert.ok(channels.length >= 150, `expected >= 150 channels, got ${channels.length}`);
  assert.equal(
    channels.some((c) => c.url.includes('tinypic.com')),
    false
  );
  assert.equal(
    channels.some((c) => c.url.includes('get.php?')),
    false
  );
  const categories = extractCategories(channels);
  assert.ok(categories.includes('TV Lokal'));
  assert.ok(categories.includes('Berita'));
  assert.ok(categories.includes('Olahraga'));
  assert.ok(categories.includes('Religi'));
});

test('filterChannels filters by source, category, favorites, and search query', () => {
  const sample = parseM3U(
    `#EXTM3U
#EXTINF:-1 group-title="LOKAL",RCTI HD
https://example.com/rcti.m3u8
#EXTINF:-1 group-title="SPORTS",NBA TV
https://example.com/nba.m3u8`,
    'local',
    'IPTV Lokal Campur'
  );
  const favs = new Set([sample[1].id]);

  assert.equal(
    filterChannels(sample, { sourceFilter: 'favorites', category: 'Semua', query: '', favoriteIds: favs }).length,
    1
  );
  assert.equal(
    filterChannels(sample, { sourceFilter: 'all', category: 'TV Lokal', query: 'rcti', favoriteIds: favs }).length,
    1
  );
  assert.equal(
    filterChannels(sample, { sourceFilter: 'master1', category: 'Semua', query: '', favoriteIds: favs }).length,
    0
  );
});
