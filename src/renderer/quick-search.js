// Quick Search window: draws the bar, the results and the preset picker. It never searches or plays by itself: the
// main window does (app.js, onQuickSearch).
'use strict';

const $ = (id) => document.getElementById(id);
const ask = (type, more) => window.quickSearch.ask({ type, ...more });
const q = $('q'), list = $('list'), chips = $('chips');

let info = { engines: [], presets: [], activePreset: '', sound: '' };
let engine = '';
let songs = [];
let selected = 0;
let picked = -1;
let lastId = 0;       // newest search asked for; answers to older ones are dropped
let shownFor = '';    // the words and engine the results on screen belong to
let timer = 0;

const engineName = () => (info.engines.find((e) => e.id === engine) || {}).name || 'music';
const wanted = () => (q.value.trim() ? `${engine}\n${q.value.trim()}` : '');

function time(sec) {
  const s = Math.round(Number(sec) || 0);
  if (s <= 0) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

function fillArt(box, song) {
  box.textContent = ([...String(song.track.title || '').trim()][0] || '♪').toUpperCase();
  if (!song.art) return;
  const img = new Image();
  img.alt = '';
  img.onerror = () => img.remove();
  img.src = song.art;
  box.appendChild(img);
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function note(text, offerVault) {
  $('note').hidden = !text;
  $('note-text').textContent = text || '';
  $('note-vault').hidden = !(offerVault && engine !== 'vault');
}

function select(i, scroll) {
  if (!songs.length) return;
  selected = (i + songs.length) % songs.length;
  [...list.children].forEach((row, n) => row.setAttribute('aria-selected', String(n === selected)));
  q.setAttribute('aria-activedescendant', `song-${selected}`);
  if (scroll) list.children[selected].scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function showSongs(next) {
  songs = next;
  list.replaceChildren(...songs.map((song, i) => {
    const row = el('li', 'song');
    row.id = `song-${i}`;
    row.setAttribute('role', 'option');
    const art = el('span', 'art');
    fillArt(art, song);
    const text = el('div', 'text');
    text.append(el('div', 'title', song.track.title || 'Untitled'), el('div', 'artist', song.track.artist || 'Unknown artist'));
    row.append(art, text);
    if (song.offline) row.append(el('span', 'saved', 'Offline'));
    row.append(el('span', 'time', time(song.track.duration)));
    return row;
  }));
  list.hidden = !songs.length;
  list.scrollTop = 0;
  q.setAttribute('aria-expanded', String(!!songs.length));
  q.removeAttribute('aria-activedescendant');
  select(0);
}

function drawEngines() {
  $('engines').replaceChildren(...info.engines.map((e, i) => {
    const b = el('button', '', e.name);
    b.type = 'button';
    b.title = `Alt+${i + 1}`;
    b.setAttribute('aria-pressed', String(e.id === engine));
    b.onclick = () => setEngine(e.id);
    return b;
  }));
  q.placeholder = engine === 'vault' ? 'Search your Offline Vault' : `Search ${engineName()}`;
}

function stopWaiting() {
  clearTimeout(timer);
  lastId += 1;
}

function search(wait) {
  stopWaiting();
  ask('cancel');
  if (!q.value.trim()) {
    shownFor = '';
    showSongs([]);
    note('');
    return;
  }
  const id = lastId;
  timer = setTimeout(() => {
    if (!songs.length) note(`Searching ${engine === 'vault' ? 'your Offline Vault' : engineName()}`);
    ask('search', { id, query: q.value.trim(), engine });
  }, wait);
}

function setEngine(id) {
  q.focus();
  if (id === engine || !info.engines.some((e) => e.id === id)) return;
  engine = id;
  ask('engine', { engine });
  drawEngines();
  showSongs([]);
  search(0);
}

function pick(i) {
  if (!songs[i]) return;
  // The song on screen can't change under the picker.
  stopWaiting();
  ask('cancel');
  picked = i;
  const { track } = songs[i];
  fillArt($('p-art'), songs[i]);
  $('p-title').textContent = track.title || 'Untitled';
  $('p-artist').textContent = track.artist || 'Unknown artist';
  $('p-sound').textContent = info.sound && !info.activePreset ? `Pick a preset. Play now keeps your sound: ${info.sound}` : 'Pick a preset to play it that way';
  chips.replaceChildren(...info.presets.map((p) => {
    const b = el('button', '', p.name);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(p.id === info.activePreset));
    b.onclick = () => play(p.id);
    return b;
  }));
  $('finder').hidden = true;
  $('picker').hidden = false;
  $('play').focus();
}

function unpick() {
  picked = -1;
  $('picker').hidden = true;
  $('finder').hidden = false;
  q.focus();
  if (wanted() !== shownFor) search(0);
}

function play(preset) {
  ask('play', { tracks: songs.map((s) => s.track), index: picked, preset: preset || '', engine });
}

q.addEventListener('input', () => search(200));
// Rows appearing or scrolling under a resting mouse also send mousemove: only a mouse that really moved may select.
let mouseAt = '';
list.addEventListener('mousemove', (e) => {
  const at = `${e.screenX},${e.screenY}`;
  const moved = mouseAt && at !== mouseAt;
  mouseAt = at;
  if (!moved) return;
  const row = e.target.closest('.song');
  const i = row ? [...list.children].indexOf(row) : -1;
  if (i >= 0 && i !== selected) select(i);
});
list.addEventListener('click', (e) => {
  const row = e.target.closest('.song');
  if (row) pick([...list.children].indexOf(row));
});
$('back').onclick = unpick;
$('play').onclick = () => play('');
$('note-vault').onclick = () => setEngine('vault');
// The see-through edge around the card is still our window: a click there means "outside".
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.card')) ask('hide'); });

document.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const picking = picked >= 0;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (picking) unpick();
    else if (songs.length || q.value) { q.value = ''; search(0); q.focus(); }
    else ask('hide');
    return;
  }
  if (picking) {
    const buttons = [$('play'), ...chips.children];
    const at = buttons.indexOf(document.activeElement);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft' && at <= 0) { unpick(); return; }
    buttons[(Math.max(at, 0) + step + buttons.length) % buttons.length].focus();
    return;
  }
  if (e.altKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) {
    e.preventDefault();
    const next = info.engines[Number(e.code.slice(5)) - 1];
    if (next) setEngine(next.id);
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const n = info.engines.length;
    if (n) setEngine(info.engines[(info.engines.findIndex((x) => x.id === engine) + (e.shiftKey ? n - 1 : 1)) % n].id);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    select(selected + (e.key === 'ArrowDown' ? 1 : -1), true);
  } else if (document.activeElement === q && (e.key === 'Enter' || (e.key === 'ArrowRight' && q.selectionStart === q.value.length))) {
    // Enter while newer words are still being searched must not open a song from the old results.
    if (songs.length && wanted() === shownFor) { e.preventDefault(); pick(selected); }
  }
});

window.quickSearch.onOpen((d) => {
  if (picked >= 0) { picked = -1; $('picker').hidden = true; $('finder').hidden = false; }
  if (d.engine) engine = d.engine;
  mouseAt = '';
  q.focus();
  q.select();
});
window.quickSearch.onHidden(stopWaiting);
window.quickSearch.onAnswer((a) => {
  if (a.type === 'open') {
    info = a;
    if (!info.engines.some((e) => e.id === engine)) engine = info.engines.some((e) => e.id === a.engine) ? a.engine : info.engines[0].id;
    drawEngines();
    if (picked < 0 && wanted() !== shownFor) search(0);
    return;
  }
  if (a.type !== 'search' || a.id !== lastId) return;
  shownFor = wanted();
  showSongs(a.songs);
  if (a.problem === 'offline') note("You're offline", true);
  else if (a.problem === 'unreachable') note(`Couldn't reach ${engineName()}. Your network may be blocking it`, true);
  else if (a.problem) note(`${engineName()} search didn't work. Try again in a moment`, true);
  else note(songs.length ? '' : (engine === 'vault' ? 'Nothing in your Offline Vault matches' : 'No songs found'));
});

// The window is only as tall as the card, so it never covers what's around it.
new ResizeObserver(() => ask('size', { height: $('card').offsetHeight + 48 })).observe($('card'));
