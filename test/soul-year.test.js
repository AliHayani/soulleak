'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { rollup, years, byTime, hm, hours, peak, span } = require('../src/renderer/soul-year');

const song = (title, playCount, secondsListened, more) => ({ id: title, title, artist: 'X', artwork: '', playCount, secondsListened, ...more });
const month = (key, tracks, artists = {}) => ({
  month: key, tracks, artists, totalSeconds: Object.values(tracks).reduce((n, t) => n + (Number(t.secondsListened) || 0), 0),
});
const rank = (list) => Object.values(list).sort(byTime).map((x) => x.title || x.name);

test('listening time ranks, not plays; a tie goes to plays, then the name', () => {
  const y = rollup([month('2026-11', { a: song('A', 20, 2400), b: song('B', 5, 3600) })], 2026);
  assert.deepStrictEqual(rank(y.tracks), ['B', 'A']);
  assert.deepStrictEqual([song('d', 1, 60), song('c', 1, 60), song('e', 2, 60), song('z', 0, 61)].sort(byTime).map((t) => t.title), ['z', 'e', 'c', 'd']);
  const artists = rollup([{ month: '2026-01', totalSeconds: 9, tracks: {}, artists: { p: { name: 'P', playCount: 9, secondsListened: 1 }, q: { name: 'Q', playCount: 1, secondsListened: 8 } } }], 2026).artists;
  assert.deepStrictEqual(rank(artists), ['Q', 'P']);
});

test('the year is exactly the sum of its months, and other years stay out', () => {
  const rows = [];
  for (let m = 1; m <= 12; m++) rows.push(month(`2026-${String(m).padStart(2, '0')}`, { a: song('A', 1, m * 101), [`s${m}`]: song(`S${m}`, 1, 7) }));
  const before = JSON.stringify(rows);
  const y = rollup([month('2025-12', { a: song('A', 9, 9999) }), ...rows.reverse(), month('2027-01', { a: song('A', 9, 9999) }), { month: '2026-13', totalSeconds: 5 }], 2026);
  const want = rows.reduce((n, b) => n + b.totalSeconds, 0);
  assert.strictEqual(y.totalSeconds, want);
  assert.strictEqual(y.monthSeconds.reduce((a, b) => a + b, 0), want);
  assert.strictEqual(Object.values(y.tracks).reduce((n, t) => n + t.secondsListened, 0), want);
  assert.strictEqual(peak(y), 11);
  assert.strictEqual(span(y), 'All 12 months of 2026');
  assert.strictEqual(JSON.stringify(rows.reverse()), before, 'the monthly records are only read');
});

test('missing numbers count as zero, never NaN', () => {
  const y = rollup([
    { month: '2026-03', totalSeconds: undefined, tracks: { a: song('A', 10, undefined), n: null } },
    { month: '2026-04', totalSeconds: 30, tracks: { a: song('A', null, 30) }, artists: null },
  ], 2026);
  assert.strictEqual(y.totalSeconds, 30);
  assert.deepStrictEqual([y.tracks.a.playCount, y.tracks.a.secondsListened], [10, 30]);
  assert.strictEqual(rollup([], 2026).totalSeconds, 0);
  assert.strictEqual(peak(rollup([], 2026)), -1);
});

test('a song in several months is one row with the newest filled-in details; ids that differ by case stay apart', () => {
  const y = rollup([
    month('2026-12', { 'yt:aB': song('Untitled', 1, 10, { artist: '', artwork: '' }) }),
    month('2026-10', { 'yt:aB': song('Old', 1, 10, { artwork: 'https://x/old.jpg' }), 'yt:ab': song('Other', 1, 5) }),
    month('2026-11', { 'yt:aB ': song('New', 1, 10, { artwork: 'https://x/new.jpg' }) }),
  ], 2026);
  assert.strictEqual(Object.keys(y.tracks).length, 2);
  const t = y.tracks['yt:aB'];
  assert.deepStrictEqual([t.title, t.artist, t.artwork, t.secondsListened, t.playCount], ['New', 'X', 'https://x/new.jpg', 30, 3]);
  assert.strictEqual(span(y), 'Based on 3 tracked months in 2026 (October to December)');
});

test('years come from months with listening, newest first', () => {
  assert.deepStrictEqual(years([{ month: '2025-02', totalSeconds: 1 }, { month: '2027-01', totalSeconds: 0 }, { month: '2026-01', totalSeconds: 2 }, { month: 'bad', totalSeconds: 9 }]), ['2026', '2025']);
});

test('times never round a real listen down to zero hours', () => {
  const cases = [[0, '0 min'], [45, '< 1 min'], [60, '1 min'], [2520, '42 min'], [3599, '59 min'], [3600, '1h 00m'], [3660, '1h 01m'], [15480, '4h 18m'], [363600, '101h 00m'], [undefined, '0 min']];
  for (const [s, text] of cases) assert.strictEqual(hm(s), text);
  assert.strictEqual(hours(513000), '142.5 h');
  assert.strictEqual(hours(2520), '42 min');
});
