'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { TARGET_YEAR, targetMs, phaseAt, format } = require('../src/renderer/new-year');

test('the target is local midnight, and the states change exactly on local days', () => {
  const d = new Date(targetMs());
  assert.deepStrictEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [TARGET_YEAR, 0, 1, 0, 0]);
  const y = TARGET_YEAR;
  const cases = [
    [new Date(y - 1, 11, 24, 23, 59, 59), 'before'], [new Date(y - 1, 11, 25), 'countdown'],
    [new Date(y - 1, 11, 31, 23, 59, 59), 'countdown'], [new Date(y, 0, 1), 'celebrate'],
    [new Date(y, 0, 7, 23, 59, 59), 'celebrate'], [new Date(y, 0, 8), 'expired'],
  ];
  for (const [at, phase] of cases) assert.strictEqual(phaseAt(at.getTime()), phase, String(at));
});

test('the countdown format gets finer as midnight approaches and never goes negative', () => {
  const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;
  const cases = [
    [2 * D + 5 * H + 7 * M, '2d 05h 07m'], [D + 1, '1d 00h 01m'], [D, '24:00:00'], [H + S, '01:00:01'],
    [H, '60:00'], [59 * M + 59 * S, '59:59'], [11 * S, '00:11'], [10 * S, '10'], [1, '1'], [0, '0'], [-5 * S, '0'],
  ];
  for (const [left, text] of cases) assert.strictEqual(format(left), text);
});
