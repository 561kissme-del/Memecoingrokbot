import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { PLANS } from '../server/config.js';
import { featuresOf, flows, NAMES, priceAt } from '../server/features.js';
import { guard, readAudit } from '../server/guard.js';
import { checkIdea, loadIdeas } from '../server/ideas.js';
import { confirms, decide, judge, lesson, passes, predict, proof, split, stats, train } from '../server/learner.js';
import { costEachWay, feeAt, netPct, openSim, stepSim, stopPrice } from '../server/sim.js';
import { openStore } from '../server/store.js';
import { checkBot, createCrew, recordOf } from '../server/crew.js';
import { gate, newBook, remember, watchDrawdown } from '../server/risk.js';
import { loadStrategy, tighten } from '../server/strategy.js';
import { curveAddress, decode58, encode58, readMint } from '../server/solana.js';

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
const LIMITS = loadStrategy(new URL('../strategy', import.meta.url).pathname).limits;
const CHAIN = { mintOff: true, freezeOff: true, risky: [], devPct: 0 }, ASSET = { liquidity: 9000, audit: { topHoldersPercentage: 20, devBalancePercentage: 1, devMints: 1 } };
test('the guard waits for facts and refuses dangerous coins', () => {
  assert.equal(guard(null, LIMITS).state, 'waiting');
  assert.equal(guard(readAudit(ASSET, null), LIMITS).state, 'waiting');
  assert.equal(guard(readAudit({ ...ASSET, audit: {} }, CHAIN), LIMITS).state, 'waiting');
  assert.equal(guard(readAudit(ASSET, CHAIN), LIMITS).state, 'safe');
  for (const chain of [{ mintOff: false }, { freezeOff: false }, { risky: [12] }]) assert.equal(guard(readAudit(ASSET, { ...CHAIN, ...chain }), LIMITS).state, 'unsafe');
  for (const audit of [{ topHoldersPercentage: 80 }, { devBalancePercentage: 30 }, { devMints: 606, devMigrations: 2 }]) assert.equal(guard(readAudit({ ...ASSET, audit: { ...ASSET.audit, ...audit } }, CHAIN), LIMITS).state, 'unsafe');
  assert.equal(guard(readAudit({ ...ASSET, liquidity: 2999 }, CHAIN), LIMITS).state, 'unsafe');
});
test('a missing creator share never counts as zero', () => {
  assert.equal(guard(readAudit(ASSET, { ...CHAIN, devPct: null }), LIMITS).state, 'waiting');
  assert.equal(guard(readAudit(ASSET, { ...CHAIN, devPct: 12 }), LIMITS).state, 'unsafe');
  const { devMints, ...audit } = ASSET.audit; assert.equal(guard(readAudit({ ...ASSET, audit }, CHAIN), LIMITS).state, 'waiting');
  assert.equal(guard(readAudit({ ...ASSET, audit: { ...ASSET.audit, devMints: 429 } }, CHAIN), LIMITS).state, 'unsafe');
});
test('hidden token rules are read from the chain', () => {
  const mint = (...ext) => { const b = Buffer.alloc(166 + ext.reduce((a, [, d]) => a + 4 + d.length, 0)); let p = 166; for (const [t, d] of ext) { b.writeUInt16LE(t, p); b.writeUInt16LE(d.length, p + 2); Buffer.from(d).copy(b, p + 4); p += 4 + d.length; } return b; };
  assert.deepEqual(readMint(mint([18, [1]], [19, [1, 2]])).risky, []);
  assert.deepEqual(readMint(mint([18, [1]], [12, [9]], [1, [3]])).risky, [12, 1]); assert.deepEqual(readMint(mint([14, [0, 0]])).risky, []); assert.deepEqual(readMint(mint([14, [0, 7]])).risky, [14]);
  const b = Buffer.alloc(82); b.writeUInt32LE(1, 0); assert.equal(readMint(b).mintOff, false); assert.equal(readMint(b).freezeOff, true);
});
test('a newer strategy can tighten the hard limits but never loosen them', () => {
  const v1 = JSON.parse(fs.readFileSync(new URL('../strategy/strategy.v1.json', import.meta.url)));
  const next = structuredClone(v1); Object.assign(next.hardLimits, { maxSolPerTrade: 5, dailyLossLimitPct: 3, minLiquidityUsd: 10, cooldownPerTokenSeconds: 1800, blockActiveMintAuthority: false });
  const { limits, loosened } = tighten(v1, next);
  assert.equal(limits.maxSolPerTrade, 0.25); assert.equal(limits.dailyLossLimitPct, 3); assert.equal(limits.minLiquidityUsd, 3000); assert.equal(limits.cooldownPerTokenSeconds, 1800); assert.equal(limits.blockActiveMintAuthority, true);
  assert.deepEqual(loosened.sort(), ['blockActiveMintAuthority', 'maxSolPerTrade', 'minLiquidityUsd']);
});
test('every risk limit stops a buy', () => {
  const T = 1e12, base = () => ({ t: T, book: newBook(10, T), equity: 10, held: [], mint: 'a', want: 0.15, depth: 80, priceAge: 500, limits: LIMITS, sizing: { minPositionSol: 0.03, maxPositionPctOfPoolLiquidity: 1 } });
  assert.deepEqual(gate(base()), { ok: true, sol: 0.15 }); assert.equal(gate({ ...base(), want: 9 }).sol, 0.25);
  assert.ok(Math.abs(gate({ ...base(), book: newBook(1, T), equity: 1, want: 9 }).sol - 0.05) < 1e-9);
  for (const bad of [{ priceAge: 11_000 }, { priceAge: NaN }, { equity: 9.4 }, { held: Array(5).fill(0.1) }, { held: [1.99] }, { depth: 2 }]) assert.equal(gate({ ...base(), ...bad }).ok, false, JSON.stringify(bad));
  const after = (t, stop) => { const b = base(); remember(b.book, 'a', T - t, stop); return gate(b).ok; };
  assert.equal(after(59_000), false); assert.equal(after(600_000), false); assert.equal(after(901_000), true); assert.equal(after(901_000, true), false); assert.equal(after(3_601_000, true), true);
  const b = newBook(10, T); assert.equal(watchDrawdown(b, 8.6, LIMITS, T), false); assert.equal(watchDrawdown(b, 8.4, LIMITS, T), true); assert.equal(gate({ ...base(), book: b }).ok, false);
});
const bot = (o = {}) => ({ id: 'FLOW', name: 'Flow', job: 'flow', color: '#ffbd8a', does: 'Reads buying.', review: () => ({ score: 8, verdict: 'STRONG', confidence: 0.7, evidence: ['x'] }), ...o });
test('bots are checked, timed and kept from breaking anything', async () => {
  assert.equal(checkBot(bot()), null); for (const bad of [{ id: 'flow' }, { job: 'x' }, { color: 'red' }, { review: undefined }]) assert.ok(checkBot(bot(bad)));
  const crew = createCrew([bot(), bot({ id: 'BROKEN', review: () => { throw new Error('oops'); } }), bot({ id: 'WILD', review: () => ({ score: 99, verdict: 'X', confidence: 1 }) }), bot({ id: 'SLOW', review: () => new Promise(() => {}) }), bot({ id: 'RUDE', review: (i) => { i.coin.sym = 'HACKED'; return null; } }),
    bot({ id: 'BRAIN', last: true, review: ({ reports }) => ({ score: 2, verdict: 'SKIP', confidence: 1, evidence: [Object.keys(reports).join()] }) })]);
  const input = { coin: { sym: 'A', mint: 'm' } }, { reports, veto } = await crew.review(input);
  assert.deepEqual(Object.keys(reports), ['FLOW', 'BRAIN']); assert.deepEqual(reports.BRAIN.evidence, ['FLOW']); assert.equal(veto.id, 'BRAIN'); assert.equal(input.coin.sym, 'A');
  assert.deepEqual(crew.info().map((b) => b.errors), [0, 1, 1, 1, 0, 0]);
});
test('the learner can use a bot, even one that joined later', () => {
  const rows = rowsWith(900, () => 0).map((r, i) => { const v = i < 200 ? undefined : rnd() * 10, y = (v > 6 ? 30 : -20) + (rnd() - 0.5) * 30; return { ...r, x: v === undefined ? r.x : { ...r.x, 'bot:FLOW': v }, y: { scalp: y, swing: y, runner: y } }; });
  const r = lesson({ rows, champion: null, now: 1 }); assert.equal(r.matters[0].f, 'bot:FLOW'); assert.ok(r.candidate); assert.equal(r.winner, null);
  const rec = recordOf(rows, 'FLOW', stats); assert.ok(rec.high.avg > 20 && rec.low.avg < -10);
});
test('five buys of one coin are one piece of evidence', () => { const s = stats([...Array(5).fill({ mint: 'a', pct: 100 }), { mint: 'b', pct: -50 }]); assert.equal(s.coins, 2); assert.equal(s.avg, 25); });
test('the exam holds only coins newer than the lesson', () => {
  const { teach, tune, exam, examFrom } = split(rowsWith(200, () => 0));
  assert.ok(teach.every((r) => r.end < examFrom)); assert.ok(tune.every((r) => r.end < examFrom)); assert.ok(exam.every((r) => r.t >= examFrom)); assert.equal(exam.length, 50);
});
test('it finds a pattern that is really there', () => {
  const r = lesson({ rows: rowsWith(900, (x) => (x.buyShare30 > 60 ? 25 : -20) + (rnd() - 0.5) * 40), champion: null, now: 1 });
  assert.equal(r.matters[0].f, 'buyShare30'); assert.ok(r.candidate); assert.equal(r.winner, null); assert.ok(r.exams[0].avg > 10);
});
test('it rarely passes pure luck', () => {
  let passed = 0;
  for (let i = 0; i < 25; i++) if (lesson({ rows: rowsWith(400, () => (rnd() - 0.5) * 120 - 5), champion: null, now: i }).candidate) passed++;
  assert.ok(passed <= 3, `${passed} of 25 lucky passes`);
});
const picky = { kind: 'idea', id: 'e', name: 'Picky', plan: 'swing', when: [['buyShare30', '>', 50]], addedAt: 0 };
test('the second exam uses only new coins, is judged once, and decides who may trade', () => {
  const make = (win) => rowsWith(400, (x) => (x.buyShare30 > 50 ? win : -10) + rnd()), good = make(8), bad = make(-3), cut = good[250].t, candidate = { ...picky, passedAt: cut };
  const picks = (rows) => rows.filter((r) => r.t > cut && r.x.buyShare30 > 50).length;
  const some = good.slice(0, 290), early = lesson({ rows: some, champion: null, candidate, now: 9 });
  assert.equal(early.second.coins, picks(some)); assert.equal(early.second.done, false); assert.equal(early.winner, null); assert.equal(early.candidate.id, 'e');
  const pass = lesson({ rows: good, champion: null, candidate, now: 9 }); assert.equal(pass.second.coins, picks(good)); assert.ok(pass.second.coins >= 40); assert.equal(pass.winner.id, 'e'); assert.equal(pass.candidate, null);
  const fail = lesson({ rows: bad, champion: null, candidate, ideas: [picky], now: 9 }); assert.equal(fail.second.done, true); assert.equal(fail.second.passed, false); assert.equal(fail.winner, null);
  assert.equal(lesson({ rows: good, champion: null, failed: { e: cut }, ideas: [picky], now: 9 }).exams[1].coins, picks(good)); // a failed idea starts again from zero
});
test('a break-even strategy rarely gets through the second exam, a good one usually does', () => {
  const share = (edge) => { let n = 0; for (let i = 0; i < 300; i++) if (confirms(judge(picky, rowsWith(100, (x) => (x.buyShare30 > 50 ? edge : -15) + (rnd() - 0.5) * 80)))) n++; return n / 300; };
  const even = share(0), good = share(15); assert.ok(even > 0 && even < 0.07, `break-even ${even}`); assert.ok(good > 0.6, `good ${good}`);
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
  const os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ideas-')), store = openStore(':memory:'), put = (v) => fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ name: 'a', plan: 'swing', when: [['age', '<', v]] }));
  put(5); assert.equal(loadIdeas(dir, store, 100).ideas[0].addedAt, 100); assert.equal(loadIdeas(dir, store, 200).ideas[0].addedAt, 100);
  put(6); assert.equal(loadIdeas(dir, store, 300).ideas[0].addedAt, 300);
  fs.rmSync(dir, { recursive: true });
});
test('an idea buys only when every rule holds', () => { const b = { kind: 'idea', plan: 'swing', when: [['age', '<', 5], ['mcap', '>', 10]] }; assert.equal(decide(b, { age: 1, mcap: 20 }).buy, true); assert.equal(decide(b, { age: 9, mcap: 20 }).buy, false); });
test('fees follow the official table, and a bigger trade is cheaper until it moves the price', () => {
  assert.equal(feeAt(1e-7, true), 0.0125); assert.equal(feeAt(5e-6, true), 0.01); assert.equal(feeAt(5e-6, false), 0.0125); assert.equal(feeAt(1, true), 0.0075);
  assert.ok(costEachWay(9, 6000) < costEachWay(3, 6000)); assert.ok(costEachWay(90, 6000) > costEachWay(9, 6000));
  const pct = (mig) => { const s = openSim(PLANS.swing, 0, 9); stepSim(s, 1000, 5e-6, 0, mig); return netPct(s, 5e-6, 0, mig); };
  assert.ok(pct(true) > pct(false)); assert.ok(pct(true) < -3 && pct(false) > -4.5);
});
