// Quick Search: a search bar that a global shortcut opens over any app. Its own small window only shows things: the
// main window (app.js) does the searching and the playing, so there is one search and one audio engine.
const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const { readStartupConfig, writeStartupConfig } = require('../shared/platform');

const DEFAULT_KEY = 'CommandOrControl+K';
const WIDTH = 688; // the card plus the 24 px see-through edge its shadow needs
const BLUR_GRACE_MS = 150;
// Taken from every app on the PC, these would break copy, paste, undo and save.
const RESERVED = /^CommandOrControl\+[ACSVXYZ]$/;

const KEY_NAMES = {
  Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', Tab: 'Tab',
  Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`'
};

// A key press as an Electron shortcut ("CommandOrControl+Shift+K"), or '' while it isn't a usable one yet.
function comboFrom(input) {
  const letter = /^[a-z0-9]$/i.test(input.key || '') ? input.key.toUpperCase() : '';
  const code = input.code || '';
  const isF = /^F([1-9]|1\d|2[0-4])$/.test(input.key || '');
  const key = letter || (isF ? input.key : '') || (/^Digit\d$/.test(code) ? code.slice(5) : '') || (/^Key[A-Z]$/.test(code) ? code.slice(3) : '') || KEY_NAMES[code] || '';
  if (!key || !(isF || input.control || input.alt || input.meta)) return '';
  const main = process.platform === 'darwin' ? input.meta : input.control;
  const other = process.platform === 'darwin' ? (input.control ? 'Control' : '') : (input.meta ? 'Super' : '');
  return [main && 'CommandOrControl', other, input.alt && 'Alt', input.shift && 'Shift', key].filter(Boolean).join('+');
}

// Holding the shortcut down makes Windows send it again and again: only a new press may open or close the bar.
function createPressFilter() {
  let last = -Infinity;
  let released = true;
  return {
    release() { released = true; },
    // The first repeat can come up to a second after the press; a closed bar can't see the key go up.
    accept(now, isOpen) {
      const gap = now - last;
      last = now;
      if (gap < 250 || (!released && gap < (isOpen ? 1100 : 600))) return false;
      released = false;
      return true;
    }
  };
}

function createQuickSearch(getMainWindow) {
  const saved = readStartupConfig();
  let on = typeof saved.quickSearchOn === 'boolean' ? saved.quickSearchOn : process.platform === 'win32';
  let key = typeof saved.quickSearchKey === 'string' && saved.quickSearchKey ? saved.quickSearchKey : DEFAULT_KEY;
  let active = false;
  let win = null;
  let ready = false;
  let shownAt = 0;
  let height = 160;
  let area = null;
  const presses = createPressFilter();

  const mainWindow = () => { const m = getMainWindow(); return m && !m.isDestroyed() ? m : null; };
  const tellMain = (msg) => { const m = mainWindow(); if (m) m.webContents.send('quick-search', msg); };
  const tellBar = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data); };

  function place() {
    const w = Math.min(WIDTH, area.width);
    win.setBounds({
      x: Math.round(area.x + (area.width - w) / 2),
      y: Math.round(area.y + area.height * 0.22) - 24,
      width: w,
      height: Math.min(height, Math.round(area.height * 0.78))
    });
  }

  function show() {
    area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    place();
    win.setAlwaysOnTop(true, 'screen-saver'); // above the mini-player too
    win.show();
    place(); // moving to a screen with another scale can change the size once: set it again
    win.focus();
    shownAt = Date.now();
    tellBar('quick-search-open', { engine: readStartupConfig().quickSearchEngine || '' });
    tellMain({ type: 'open' });
  }

  function hide() {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    // Or Windows leaves the keyboard with the hidden window. An on-top window hands it to the next on-top one, not to
    // the app you came from, so the bar stops being on top first.
    if (win.isFocused()) { win.setAlwaysOnTop(false); win.blur(); }
    win.hide();
    tellBar('quick-search-hidden');
    tellMain({ type: 'cancel' });
  }

  function build() {
    ready = false;
    win = new BrowserWindow({
      width: WIDTH,
      height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      title: 'Soulleak Quick Search',
      webPreferences: { preload: path.join(__dirname, 'quick-search-preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false }
    });
    const mine = win;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyUp') presses.release(); });
    // Focus can bounce for a moment while the bar opens, so an early blur is checked again instead of closing it.
    win.on('blur', () => {
      const early = BLUR_GRACE_MS - (Date.now() - shownAt);
      if (early <= 0) hide();
      else setTimeout(() => { if (win === mine && !mine.isDestroyed() && !mine.isFocused()) hide(); }, early);
    });
    win.on('closed', () => { if (win === mine) win = null; });
    win.webContents.on('render-process-gone', () => { if (!mine.isDestroyed()) mine.destroy(); });
    win.loadFile(path.join(__dirname, '../renderer/quick-search.html'))
      .then(() => { if (win === mine) { ready = true; show(); } })
      .catch((e) => console.warn('[quick search] could not open', e.message));
  }

  function toggle() {
    const isOpen = !!(win && win.isVisible());
    if (!presses.accept(Date.now(), isOpen)) return;
    if (isOpen) { hide(); return; }
    const main = mainWindow();
    if (!main) return;
    // First-time setup is still on screen: nothing to search with yet.
    if (!main.webContents.getURL().includes('index.html')) { main.show(); main.focus(); return; }
    // Inside Soulleak, Ctrl+K keeps going to the normal search box.
    if (key === DEFAULT_KEY && main.isFocused()) { tellMain({ type: 'focus-search' }); return; }
    if (!win) build();
    else if (ready) show();
  }

  function register() {
    if (active) globalShortcut.unregister(key);
    active = false;
    if (on) {
      try { active = globalShortcut.register(key, toggle); } catch (_) { active = false; }
      if (!active) console.warn('[quick search] could not register', key);
    }
    return active;
  }

  const status = (error = '') => ({ on, active, error, key, label: key.replace('CommandOrControl', process.platform === 'darwin' ? 'Cmd' : 'Ctrl').replace('Super', 'Win') });

  function setKey(next) {
    if (next === key) { register(); return status(); }
    if (RESERVED.test(next)) return status('reserved');
    // Soulleak's own media and mini-player shortcuts.
    if (globalShortcut.isRegistered(next)) return status('taken');
    const before = key;
    if (active) globalShortcut.unregister(key);
    active = false;
    key = next;
    // With the switch off the new shortcut is still tried once, so "taken" shows now and not later.
    let free = false;
    try { free = globalShortcut.register(key, toggle); } catch (_) {}
    if (free && !on) globalShortcut.unregister(key);
    active = free && on;
    if (!free) { key = before; register(); return status('taken'); }
    writeStartupConfig({ quickSearchKey: key });
    return status();
  }

  // Waits for the next usable key press in the main window. Esc, or leaving the window, cancels.
  let endCapture = null;
  function nextCombo(main) {
    return new Promise((resolve) => {
      const done = (combo) => {
        endCapture = null;
        main.removeListener('blur', cancel);
        if (!main.isDestroyed()) main.webContents.removeListener('before-input-event', onKey);
        resolve(combo);
      };
      const cancel = () => done('');
      const onKey = (e, input) => {
        e.preventDefault(); // or the app's own shortcuts would run while you choose
        if (input.type !== 'keyDown') return;
        if (input.key === 'Escape') { cancel(); return; }
        const combo = comboFrom(input);
        if (combo) done(combo);
      };
      endCapture = done;
      main.on('blur', cancel);
      main.webContents.on('before-input-event', onKey);
    });
  }

  ipcMain.handle('quick-search-get', () => { if (on && !active) register(); return status(); });
  ipcMain.handle('quick-search-set', (e, value) => {
    on = !!value;
    writeStartupConfig({ quickSearchOn: on });
    if (!on) hide();
    register();
    return status();
  });
  ipcMain.handle('quick-search-rebind', async (e, cancel) => {
    const main = mainWindow();
    if (!main) return status();
    if (endCapture) { endCapture(''); return status(); } // clicked again, or somewhere else, while waiting: cancel
    if (cancel) return status();
    globalShortcut.setSuspended(true);
    let combo = '';
    try { combo = await nextCombo(main); } finally { globalShortcut.setSuspended(false); }
    return combo ? setKey(combo) : status();
  });
  ipcMain.on('quick-search-answer', (e, msg) => {
    const main = mainWindow();
    // A closed bar asks again when it opens; told now, it would search unseen.
    if (main && e.sender === main.webContents && win && win.isVisible()) tellBar('quick-search-answer', msg);
  });
  ipcMain.on('quick-search-ask', (e, msg) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents || !msg) return;
    if (msg.type === 'hide') hide();
    else if (msg.type === 'size') {
      height = Math.max(80, Math.min(900, Math.round(Number(msg.height) || 0)));
      if (area) place();
    } else if (msg.type === 'engine') writeStartupConfig({ quickSearchEngine: String(msg.engine) });
    else if (msg.type === 'search' || msg.type === 'cancel') tellMain(msg);
    else if (msg.type === 'play') { hide(); tellMain(msg); }
  });
  // A hidden window would keep a closed Soulleak running, unseen.
  app.on('before-quit', () => { if (win && !win.isDestroyed()) win.destroy(); });

  register();
}

module.exports = { createQuickSearch, comboFrom, createPressFilter };
