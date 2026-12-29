const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

test('the first update check waits until the window is listening, so its popup is never missed', async (t) => {
  const ipcMain = Object.assign(new EventEmitter(), { handle() {}, removeHandler() {} });
  const electron = { app: { isPackaged: false, getPath: () => __dirname, setVersion() {}, getVersion: () => '1.0.0' }, ipcMain, shell: {} };
  const load = Module._load;
  Module._load = (name, ...rest) => (name === 'electron' ? electron : load(name, ...rest));
  t.after(() => { Module._load = load; });
  let checks = 0;
  t.mock.method(globalThis, 'fetch', async () => { checks++; return { ok: true, json: async () => ({ tag_name: 'soulleak-v999.0.0' }) }; });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

  const sent = [];
  const win = { isDestroyed: () => false, webContents: { send: (channel, data) => sent.push([channel, data.version]) } };
  require('../src/main/updater').initUpdater(() => win);
  t.mock.timers.tick(60 * 1000);
  assert.strictEqual(checks, 0, 'nothing is checked while the window is still loading');

  ipcMain.emit('updates-ready');
  await new Promise(setImmediate);
  assert.deepStrictEqual(sent, [['update-available', '999.0.0']]);
});

test('the window says it is ready only after it listens for updates', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/renderer/app.js'), 'utf8');
  const ready = app.indexOf('api.updatesReady()');
  for (const name of ['onUpdateAvailable', 'onUpdateDownloaded', 'onUpdateReady', 'onUpdateError']) {
    assert.ok(app.indexOf(`api.${name}(`) > 0 && ready > app.indexOf(`api.${name}(`), name);
  }
});

test('an update installs without the installer window, then reopens Soulleak', (t) => {
  const ipcMain = Object.assign(new EventEmitter(), { handle() {}, removeHandler() {} });
  const electron = { app: { isPackaged: true, getPath: () => __dirname, setVersion() {}, getVersion: () => '1.0.0' }, ipcMain, shell: {} };
  const installs = [];
  const autoUpdater = Object.assign(new EventEmitter(), { setFeedURL() {}, quitAndInstall: (...args) => installs.push(args), downloadUpdate: async () => {} });
  const load = Module._load;
  Module._load = (name, ...rest) => ({ electron, 'electron-updater': { autoUpdater } }[name] || load(name, ...rest));
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  const file = require.resolve('../src/main/updater');
  delete require.cache[file];
  t.after(() => { Module._load = load; Object.defineProperty(process, 'platform', platform); delete require.cache[file]; });
  t.mock.timers.enable({ apis: ['setInterval'] });

  require(file).initUpdater(() => null);
  ipcMain.emit('install-update-now'); // pressed while it is still downloading
  autoUpdater.emit('update-downloaded');
  ipcMain.emit('install-update-now'); // pressed once it is ready
  assert.deepStrictEqual(installs, [[true, true], [true, true]]);
});
