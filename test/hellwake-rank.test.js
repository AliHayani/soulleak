const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
const { ranks, at } = new Function(`${/const OB_RANKS = \[[\s\S]*?\n  \];/.exec(app)[0]}
  ${/function rankIndexFor[\s\S]*?\n  }/.exec(app)[0]}
  return { ranks: OB_RANKS, at: (hours) => OB_RANKS[rankIndexFor(hours * 3600)].id };`)();

test('Hellwake unlocks at exactly 150 hours and the older ranks keep their times', () => {
  assert.strictEqual(at(149.999), 'true-larper');
  assert.strictEqual(at(150), 'hellwake');
  assert.deepStrictEqual(ranks.map((r) => r.at), [0, 30, 90, 210, 420, 1440, 3000, 9000]);
});

test('each ceremony belongs to its own rank, not to whichever rank is on top', () => {
  assert.match(app, /SoulleakAscension\.check\(cur\.id === 'true-larper'\)/);
  assert.match(app, /SoulleakHellwakeRite\.check\(cur\.id === 'hellwake'\)/);
});

test('the ceremony ships with its recorded sound', () => {
  const file = /fetch\('([^']+\.ogg)'\)/.exec(fs.readFileSync(path.join(__dirname, '../src/renderer/hellwake-rite.js'), 'utf8'))[1];
  assert.strictEqual(fs.readFileSync(path.join(__dirname, '../src/renderer', file)).toString('latin1', 0, 4), 'OggS');
});

test('both ceremonies can be replayed, and Esc there does not close Settings behind them', () => {
  assert.match(app, /r\.id === 'true-larper' \|\| r\.id === 'hellwake'/);
  assert.match(app, /'Escape'\) && document\.querySelector\('[^']*\.sl-asc, \.vr'\)\) return;/);
});
