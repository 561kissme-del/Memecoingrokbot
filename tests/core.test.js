import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANS } from '../server/config.js';
import { featuresOf, flows, NAMES, priceAt } from '../server/features.js';
import { guard, readAudit } from '../server/guard.js';
import { checkIdea, loadIdeas } from '../server/ideas.js';
import { decide, judge, lesson, passes, predict, proof, split, stats, train } from '../server/learner.js';
import { openSim, stepSim, stopPrice } from '../server/sim.js';
import { openStore } from '../server/store.js';
import { curveAddress, decode58, encode58 } from '../server/solana.js';

function run(plan, prices, stepMs = 1000) { const s = openSim(plan, 0, 5); for (let i = 0; i < prices.length; i++) { const d = stepSim(s, i * stepMs, prices[i], 0); if (d) return d; } return null; }
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rowsWith = (n, y) => Array.from({ length: n }, (_, i) => { const x = Object.fromEntries(NAMES.map((f) => [f, rnd() * 100])); const v = y(x); return { mint: `m${i}`, t: i * 1000, end: i * 1000 + 500, x, y: { scalp: v, swing: v, runner: v } }; });

test('a buy fills one second late, not at the price it saw', () => {
  const s = openSim(PLANS.swing, 0, 5);
  stepSim(s, 0, 1, 0); assert.equal(s.entry, null);
  stepSim(s, 1000, 1.5, 0); assert.equal(s.entry, 1.5);
});
test('a flat trade loses the costs', () => { const d = run(PLANS.scalp, Array(60).fill(1)); assert.equal(d.why, 'time'); assert.ok(d.pct < -4 && d.pct > -5); });
test('a stop sells at the next price, however bad', () => { const d = run(PLANS.swing, [1, 1, 0.7, 0.2]); assert.equal(d.why, 'stop'); assert.ok(d.pct < -79); });
test('the target pays', () => { const d = run(PLANS.scalp, [1, 1, 1.3, 1.3]); assert.equal(d.why, 'target'); assert.ok(d.pct > 20); });
test('the stop line only rises', () => { const s = openSim(PLANS.swing, 0, 5); stepSim(s, 1000, 1, 0); const a = stopPrice(s); stepSim(s, 2000, 1.8, 0); assert.ok(stopPrice(s) > a); });
test('addresses survive a round trip', () => { const k = '92CQCeAwe8QfKHAZ6xPvjCaSgaJe79krJAsSVj5Rpump'; assert.equal(encode58(decode58(k)), k); assert.equal(curveAddress(k), '7aPFACfLeHjc9JN8VioEzgT6AY6U6b7xo83gTziSQUgs'); });
test('prices and flows never look into the future', () => {
  const s = [{ t: 0, p: 1, l: 10, m: false }, { t: 5000, p: 2, l: 14, m: false }, { t: 9000, p: 3, l: 11, m: false }];
  assert.equal(priceAt(s, 6000), 2); assert.equal(priceAt(s, -1), null);
  const f = flows(s, 1, 6000); assert.equal(f.buy, 4); assert.equal(f.sell, 0);
});
test('migration is not counted as a trade', () => assert.equal(flows([{ t: 1000, p: 1, l: 85, m: false }, { t: 2000, p: 1, l: 120, m: true }], 0, 9000).n, 0));
test('features are always numbers', () => {
  const x = featuresOf({ s: [{ t: 0, p: 1e-7, l: 3, m: false }], audit: null, bornAt: 0, migrated: false }, 1000, 120);
  assert.deepEqual(Object.keys(x), NAMES); for (const k of NAMES) assert.ok(Number.isFinite(x[k]), k);
});
test('the guard refuses unknown and dangerous coins', () => {
  assert.equal(guard(null).state, 'waiting');
  assert.equal(guard(readAudit({ audit: { mintAuthorityDisabled: true } })).state, 'waiting');
  const ok = { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 20, devBalancePercentage: 1 };
  assert.equal(guard(readAudit({ audit: ok })).state, 'safe');
  for (const bad of [{ freezeAuthorityDisabled: false }, { topHoldersPercentage: 80 }, { devBalancePercentage: 30 }, { devMints: 606, devMigrations: 2 }]) assert.equal(guard(readAudit({ audit: { ...ok, ...bad } })).state, 'unsafe');
});
test('five buys of one coin are one piece of evidence', () => { const s = stats([...Array(5).fill({ mint: 'a', pct: 100 }), { mint: 'b', pct: -50 }]); assert.equal(s.coins, 2); assert.equal(s.avg, 25); });
test('the exam holds only coins newer than the lesson', () => {
  const { teach, tune, exam, examFrom } = split(rowsWith(200, () => 0));
  assert.ok(teach.every((r) => r.end < examFrom)); assert.ok(tune.every((r) => r.end < examFrom)); assert.ok(exam.every((r) => r.t >= examFrom)); assert.equal(exam.length, 50);
});
test('it finds a pattern that is really there', () => {
  const r = lesson({ rows: rowsWith(900, (x) => (x.buyShare30 > 60 ? 25 : -20) + (rnd() - 0.5) * 40), champion: null, now: 1 });
  assert.equal(r.matters[0].f, 'buyShare30'); assert.ok(r.winner); assert.ok(r.exams[0].avg > 10);
});
test('it rarely passes pure luck', () => {
  let passed = 0;
  for (let i = 0; i < 25; i++) if (lesson({ rows: rowsWith(400, () => (rnd() - 0.5) * 120 - 5), champion: null, now: i }).winner) passed++;
  assert.ok(passed <= 3, `${passed} of 25 lucky passes`);
});
test('one lucky coin does not pass the exam', () => { const j = judge({ kind: 'idea', plan: 'swing', when: [['age', '>', -1]] }, rowsWith(40, () => -2).map((r, i) => (i ? r : { ...r, y: { scalp: 900, swing: 900, runner: 900 } }))); assert.ok(j.avg > 0); assert.equal(passes(j), false); });
test('an idea is judged only on coins seen after it was written', () => {
  const idea = { kind: 'idea', id: 'i', name: 'i', plan: 'swing', when: [['age', '>', -1]], addedAt: 150_000 };
  assert.equal(lesson({ rows: rowsWith(200, () => 5), champion: null, ideas: [idea], now: 1 }).exams[1].coins, 49);
});
test('proof needs many coins', () => { const t = (n) => Array.from({ length: n }, (_, i) => ({ mint: `${i}`, pct: 8 + (i % 2) })); assert.equal(proof(t(50), 0).proven, false); assert.equal(proof(t(120), 0).proven, true); });
test('models survive being saved', () => { const { model } = train(rowsWith(200, (x) => x.age), 'swing'); const x = rowsWith(1, () => 0)[0].x; assert.equal(predict(JSON.parse(JSON.stringify(model)), x), predict(model, x)); });
test('ideas are checked and their clock restarts when the rules change', async () => {
  assert.equal(checkIdea({ name: 'a', plan: 'swing', when: [['age', '<', 5]] }), null); assert.ok(checkIdea({ name: 'a', plan: 'swing', when: [['nope', '<', 5]] })); assert.ok(checkIdea({ name: 'a', plan: 'x', when: [['age', '<', 5]] }));
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ideas-')), store = openStore(':memory:'), put = (v) => fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ name: 'a', plan: 'swing', when: [['age', '<', v]] }));
  put(5); assert.equal(loadIdeas(dir, store, 100).ideas[0].addedAt, 100); assert.equal(loadIdeas(dir, store, 200).ideas[0].addedAt, 100);
  put(6); assert.equal(loadIdeas(dir, store, 300).ideas[0].addedAt, 300);
  fs.rmSync(dir, { recursive: true });
});
test('an idea buys only when every rule holds', () => { const b = { kind: 'idea', plan: 'swing', when: [['age', '<', 5], ['mcap', '>', 10]] }; assert.equal(decide(b, { age: 1, mcap: 20 }).buy, true); assert.equal(decide(b, { age: 9, mcap: 20 }).buy, false); });
