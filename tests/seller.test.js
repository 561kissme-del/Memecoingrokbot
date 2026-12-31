import assert from 'node:assert/strict';
import test from 'node:test';
import { bestClock, CHECKS, dueCheck, finishedChecks, noteCheck, SELL_NAMES, sellerLesson, wantsOut } from '../server/seller.js';
import { PLAN_IDS, PLANS } from '../server/config.js';
import { openSim, stepSim } from '../server/sim.js';
import { openStore } from '../server/store.js';

/** Made-up coins. With `signal`, a coin whose buying dries up goes on to fall. */
export function world(coins, signal, seed = 1, from = 0) {
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), rows = [];
  for (let c = 0; c < coins; c++) for (let m = 0; m < 3; m++) {
    const t = (from + c) * 1e6 + m * 1e5, fades = rnd() < 0.5, turn = 1 + Math.floor(rnd() * 5), end = fades && signal ? -25 + rnd() * 10 : (rnd() - 0.45) * 40;
    for (let k = 0; k < 8; k++) {
      const dry = fades && k >= turn, x = Object.fromEntries(SELL_NAMES.map((n) => [n, rnd()]));
      x.buyShare30 = dry ? rnd() * 0.3 : 0.5 + rnd() * 0.5; x.heldFor = CHECKS[k];
      rows.push({ mint: `c${from + c}`, t, end: t + 5e4, k, sell: -4 + (rnd() - 0.5) * 8, x, y: Object.fromEntries(PLAN_IDS.map((p) => [p, end])) });
    }
  }
  return rows;
}
test('checks come at set times, once each, and missed ones are skipped', () => {
  const sim = { entry: 1, openedAt: 1000 };
  assert.equal(dueCheck({ entry: null }, 5000), null); assert.equal(dueCheck(sim, 10_999), null); assert.equal(dueCheck(sim, 11_000), 0);
  assert.equal(dueCheck(sim, 12_000, 0), null); assert.equal(dueCheck(sim, 1000 + 62_000, 0), 4); assert.equal(dueCheck(sim, 9e9, 12), null);
});
test('a check stores what selling would really have paid, one second later', () => {
  const m = { y: {}, sims: Object.fromEntries(PLAN_IDS.map((p) => [p, openSim(PLANS[p], 0, 9)])) };
  for (let s = 1; s <= 60; s++) {
    const price = s < 12 ? 1 : 1.1; for (const p of PLAN_IDS) if (m.y[p] === undefined) { const d = stepSim(m.sims[p], s * 1000, price, 0); if (d) m.y[p] = d.pct; }
    noteCheck(m, s * 1000, price, () => price * 100 - 100, () => ({ age: 1 }));
  }
  const c = finishedChecks(m);
  assert.deepEqual(c.map((v) => v.k), [0, 1, 2, 3]); assert.ok(Math.abs(c[0].sell - 10) < 1e-9); assert.equal(c[0].x.gain, 0); assert.equal(c[0].x.age, 1);
  assert.ok('scalp' in c[0].y);
});
test('it learns a real warning sign, and needs both exams', () => {
  const rows = world(160, true), one = sellerLesson({ rows, now: 160e6 });
  assert.equal(one.first.passed, true, JSON.stringify(one.first)); assert.equal(one.active, null); assert.ok(one.first.sold > one.first.held && one.first.sold > one.first.clock);
  const early = sellerLesson({ rows: [...rows, ...world(20, true, 5, 160)], candidate: one.candidate, now: 180e6 });
  assert.equal(early.active, null); assert.equal(early.candidate.id, one.candidate.id);
  const two = sellerLesson({ rows: [...rows, ...world(60, true, 9, 161)], candidate: one.candidate, now: 230e6 });
  assert.equal(two.second.passed, true, JSON.stringify(two.second)); assert.equal(two.active.id, one.candidate.id);
  const bad = sellerLesson({ rows: [...rows, ...world(60, true, 9, 161).map((r) => ({ ...r, y: Object.fromEntries(PLAN_IDS.map((p) => [p, 30])) }))], candidate: one.candidate, now: 230e6 });
  assert.equal(bad.active, null); assert.equal(bad.candidate, null);
});
test('it waits for enough coins, and never touches a plan it has not learned', () => {
  assert.equal(sellerLesson({ rows: world(60, true), now: 1 }), null);
  assert.equal(wantsOut({ models: {}, margin: 0 }, 'swing', {}), false); assert.equal(wantsOut(null, 'swing', {}), false); assert.ok(bestClock(world(20, false)) >= 0);
});
test('checks survive being stored', () => {
  const s = openStore(':memory:'); s.addChecks({ mint: 'a', t: 1, end: 2 }, [{ k: 0, sell: -3, x: { gain: 1 }, y: { swing: 4 } }]);
  assert.deepEqual({ ...s.checks()[0] }, { mint: 'a', t: 1, end: 2, k: 0, sell: -3, x: { gain: 1 }, y: { swing: 4 } }); assert.deepEqual(s.checkCount(), { n: 1, coins: 1 });
});
