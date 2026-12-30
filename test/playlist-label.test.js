const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
const grab = (name) => app.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\r?\\n  }`))[0];
const label = new Function(`${grab('stripDirection')}\n${grab('playlistLabel')}\nreturn (name) => playlistLabel({ name });`)();

test('a playlist name cannot flip or blank the sentence around it', () => {
  assert.strictEqual(label('\u202E'), 'Untitled');
  assert.strictEqual(label('\u202E\u3164\u200B '), 'Untitled');
  assert.strictEqual(label(undefined), 'Untitled');
  assert.strictEqual(label('\u202Eabc'), 'abc');
  for (const name of ['Cochise Mix', 'أغاني', '🔥', '👩‍🚀 mix', '...']) assert.strictEqual(label(name), name);
});
