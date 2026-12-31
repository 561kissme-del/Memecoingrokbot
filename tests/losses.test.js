import assert from 'node:assert/strict';
import test from 'node:test';
import { lossesOf, reasonOf } from '../server/losses.js';
const t = (g, o = {}) => ({ mint: 'a', entry: 1, exit: 1 + g / 100, pct: g - 5, why: 'time', best: Math.max(0, g), ...o });
test('every loss gets one reason', () => {
  assert.deepEqual([t(20), t(3), t(-2), t(-8), t(-25), t(-9, { why: 'stop' }), t(-2, { best: 12 }), t(-2, { best: null })].map(reasonOf), [null, 'fees', 'flat', 'slid', 'crash', 'crash', 'gaveback', 'flat']);
});
test('the shares add up, and fees are told apart from bad picks', () => {
  const l = lossesOf([t(4), t(-2, { mint: 'b' }), t(-30, { mint: 'c', why: 'stop' }), t(28, { mint: 'd' })]);
  assert.equal(Math.round(l.reasons.reduce((a, r) => a + r.share, 0) * 100), 100); assert.ok(Math.abs(l.before - 0) < 1e-9); assert.ok(Math.abs(l.after + 5) < 1e-9); assert.equal(l.reasons[0].id, 'crash'); assert.equal(l.lost, 3);
  assert.deepEqual(lossesOf([]).reasons, []);
});
