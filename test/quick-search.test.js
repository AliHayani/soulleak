'use strict';

const test = require('node:test'), assert = require('node:assert'), Module = require('node:module');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soulleak-qs-'));
process.env.SOULLEAK_DATA_DIR = dir; // never the real settings
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A pretend Windows where another app owns Ctrl+J.
const mine = new Set(), handlers = {};
let onKey;
const page = { on: (e, fn) => { onKey = fn; }, removeListener() {} };
const electron = {
  app: { getPath: () => dir, on() {} },
  ipcMain: { handle: (name, fn) => { handlers[name] = fn; }, on() {} },
  globalShortcut: {
    register: (k) => k !== 'CommandOrControl+J' && !mine.has(k) && !!mine.add(k),
    unregister: (k) => mine.delete(k),
    isRegistered: (k) => mine.has(k),
    setSuspended() {}
  }
};
const load = Module._load;
Module._load = (id, ...rest) => (id === 'electron' ? electron : load(id, ...rest));
const { comboFrom, createPressFilter, createQuickSearch } = require('../src/main/quick-search');
Module._load = load;

const press = (code, key, mods = {}) => comboFrom({ code, key, ...mods });
const main = process.platform === 'darwin' ? { meta: true } : { control: true };

test('key presses become shortcuts; plain letters and lone modifiers do not', () => {
  assert.strictEqual(press('KeyK', 'k', main), 'CommandOrControl+K');
  assert.strictEqual(press('KeyQ', 'a', { ...main, shift: true }), 'CommandOrControl+Shift+A', 'the letter on the key, on AZERTY too');
  assert.strictEqual(press('Digit1', '&', { alt: true }), 'Alt+1');
  assert.strictEqual(press('Space', ' ', { alt: true }), 'Alt+Space');
  assert.strictEqual(press('F9', 'F9'), 'F9');
  assert.strictEqual(press('KeyK', 'K', { shift: true }), '');
  assert.strictEqual(press('ControlLeft', 'Control', main), '');
});

test('holding the shortcut opens the bar once', () => {
  const f = createPressFilter();
  let open = false, changes = 0;
  const hit = (t) => { if (f.accept(t, open)) { open = !open; changes += 1; } };
  hit(0);
  for (let t = 500; t < 3000; t += 33) hit(t); // Windows: half a second, then about 30 a second
  assert.deepStrictEqual([open, changes], [true, 1]);
  f.release();
  hit(3400); // pressed again: closes, and holding that one doesn't reopen it
  for (let t = 3900; t < 5000; t += 33) hit(t);
  assert.deepStrictEqual([open, changes], [false, 2]);
  hit(5700);
  assert.strictEqual(open, true);
});

test('a shortcut another app owns is refused and the old one keeps working', async () => {
  fs.writeFileSync(path.join(dir, 'startup.json'), '{"quickSearchOn":true}');
  createQuickSearch(() => ({ isDestroyed: () => false, on() {}, removeListener() {}, webContents: page }));
  const rebind = (code, key) => {
    const result = handlers['quick-search-rebind']();
    onKey({ preventDefault() {} }, { type: 'keyDown', code, key, ...main });
    return result;
  };
  const refused = await rebind('KeyJ', 'j');
  assert.deepStrictEqual([refused.error, refused.active, refused.key, ...mine], ['taken', true, 'CommandOrControl+K', 'CommandOrControl+K']);
  const waiting = handlers['quick-search-rebind']();
  onKey = null;
  await handlers['quick-search-rebind']({}, true);
  assert.strictEqual((await waiting).key, 'CommandOrControl+K', 'clicking somewhere else cancels the choice');
  handlers['quick-search-rebind']({}, true); // not awaited: if this broke, it would wait for a key forever
  assert.strictEqual(onKey, null, 'with nothing to cancel, it must not start catching keys');
  const accepted = await rebind('KeyL', 'l');
  assert.deepStrictEqual([accepted.error, accepted.active, accepted.key, ...mine], ['', true, 'CommandOrControl+L', 'CommandOrControl+L']);
});
