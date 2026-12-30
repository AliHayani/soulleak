// A song saved with effects is named after them, so it never replaces the normal file or plays as the original.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
const start = source.indexOf("const applyEffects = Boolean(document.getElementById('download-apply-effects')");
const end = source.indexOf(';', source.indexOf('/api/encode?title=', start)) + 1;

async function savedTitle(checked, label) {
  assert.ok(start > 0 && end > start, 'the download code is still in app.js');
  const url = await vm.runInNewContext(`(async () => { ${source.slice(start, end)} return encodeUrl; })()`, {
    document: { getElementById: () => ({ checked }) }, currentEffectsLabel: () => label, t: { title: 'Song', artist: 'X' }, bufferToProcess: {},
    state: { audioSettings: {}, serverPort: 1 }, audioEngine: { renderOffline: async () => ({}) }, audioBufferToWav: () => ({}), downloadAbort: null,
    localStorage: { getItem: () => '' }, getTrackThumbUrl: () => '', selectedFormat: 'mp3', selectedQuality: '0', Boolean, encodeURIComponent
  });
  return new URL(url).searchParams.get('title');
}

test('effects go in the name', async () => assert.strictEqual(await savedTitle(true, 'Slowed + reverb'), 'Song (Slowed + reverb)'));
test('no effects applied: the plain name', async () => assert.strictEqual(await savedTitle(false, 'Slowed + reverb'), 'Song'));
test('nothing switched on: the plain name', async () => assert.strictEqual(await savedTitle(true, ''), 'Song'));
