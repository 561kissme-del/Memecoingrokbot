import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngine, healthStep, needed } from '../server/engine.js';
import { noBuzz } from '../server/buzz.js';
import { createCrew } from '../server/crew.js';
import { loadStrategy } from '../server/strategy.js';
import { WSOL } from '../server/solana.js';
import { openStore } from '../server/store.js';

const MINT = 'FakeMint1pump';
const always = { kind: 'idea', id: 'always', name: 'Always', plan: 'swing', when: [['age', '>', -1]], addedAt: 0 };
function desk({ champion = always, audit = {}, chain = {}, bots = [], buzz = noBuzz, stage = 'stretch', progress = 80, ageDays = 0, sell = async (m, tokens) => tokens * 1e-6 * 0.98, store = openStore(':memory:') } = {}) {
  let t = 1_800_000_000_000, hooks, l = 30;
  const added = [];
  if (champion) store.set('champion', champion);
  const feed = { start() {}, stop() {}, add: (m, mig) => added.push([m, mig]), drop() {}, setHot() {}, fast: () => false, accounts: () => 1, status: () => ({ live: true, watching: 1 }) };
  const engine = createEngine({ store, strategy: loadStrategy(new URL('../strategy', import.meta.url).pathname), crew: createCrew(bots), buzz, quote: sell, chainFacts: async (ms) => new Map(ms.map((m) => [m.mint, { mintOff: true, freezeOff: true, risky: [], devPct: 1, ...chain }])), getIdeas: () => ({ ideas: [], problems: [] }), now: () => t, makeFeed: (h) => { hooks = h; return feed; },
    ask: async () => [{ id: WSOL, usdPrice: 100 }, { id: MINT, symbol: 'FAKE', dev: 'DEV1', firstPool: { createdAt: new Date(t - ageDays * 864e5).toISOString() }, holderCount: 50, liquidity: 9000, audit: { topHoldersPercentage: 20, devBalancePercentage: 1, devMints: 1, ...audit } }] });
  const price = (p, seconds = 1) => { for (let i = 0; i < seconds; i++) { t += 1000; l += i % 2 ? -0.4 : 0.6; hooks.onPrice(MINT, t, p, l, stage === 'migrated', progress); } };
  const ready = async () => { hooks.onCreate({ mint: MINT, symbol: 'FAKE', name: 'Fake' }); if (stage === 'migrated') hooks.onMigrate({ mint: MINT }); price(1e-6, 39); price(champion ? 1e-6 : 1.05e-6); await engine.audits(); engine.readTape(); await new Promise((r) => setTimeout(r, 15)); };
  return { engine, store, price, ready, added, hooks: () => hooks };
}

test('a passed strategy buys with the balance, and a win grows it', async () => {
  const d = desk(); await d.ready();
  let s = d.engine.snapshot();
  assert.equal(s.open.length, 1); assert.equal(s.open[0].book, 'balance'); assert.equal(s.open[0].sol, 0.15); assert.equal(s.cash, 9.85);
  d.price(1e-6, 3); d.price(2.5e-6, 4);
  s = d.engine.snapshot();
  assert.equal(s.open.length, 0); assert.ok(s.equity > 10.2, `equity ${s.equity}`); assert.equal(s.equity, s.cash);
  assert.equal(d.store.trades()[0].why, 'target');
});
test('a crash loses at most the bet', async () => {
  const d = desk(); await d.ready(); d.price(1e-6, 3); d.price(1e-9, 4);
  const s = d.engine.snapshot(); assert.ok(s.equity >= 9.85 && s.equity < 9.851); assert.equal(s.open.length, 0);
});
test('an unsafe coin is never bought, whatever the strategy says', async () => {
  const d = desk({ chain: { freezeOff: false } }); await d.ready();
  assert.equal(d.engine.snapshot().open.length, 0); assert.equal(d.engine.snapshot().count.refused, 1);
});
test('without a passed strategy the balance is never touched', async () => {
  const d = desk({ champion: null }); await d.ready(); d.price(1e-6, 3); d.price(1e-9, 4);
  assert.equal(d.engine.snapshot().equity, 10);
});
test('the kill switch stops buying but not learning', async () => {
  const d = desk(); d.engine.kill(true); await d.ready(); assert.equal(d.engine.snapshot().open.length, 0);
  d.price(1e-6, 1300); assert.equal(d.store.count().n, 1);
});
test('a held coin survives a restart in the right place', async () => {
  const d = desk(); await d.ready(); d.price(1e-6, 3); d.engine.stop();
  const again = desk({ store: d.store }); await again.engine.start();
  assert.deepEqual(again.added.find((a) => a[0] === MINT), [MINT, false]); assert.equal(again.engine.snapshot().open.length, 1); assert.equal(again.engine.snapshot().cash, 9.85);
  again.engine.stop();
});
test('a hole in the prices throws the moment away', async () => {
  const d = desk({ champion: null }); await d.ready(); d.price(1e-6, 3);
  const h = d.hooks(); h.onPrice(MINT, 1_800_000_000_000 + 200_000, 1e-6, 30, false);
  assert.equal(d.engine.snapshot().count.voided, 1);
});
test('a strategy that loses live is retired', async () => {
  const store = openStore(':memory:');
  for (let i = 0; i < 25; i++) store.addTrade({ book: 'balance', brain: 'always', mint: `m${i}`, sym: 'x', plan: 'swing', usd: 4, entry: 1, exit: 0.8, pct: -20, pnl: -0.8, opened: 1, closed: 2, why: 'stop' });
  const d = desk({ store }); await d.ready(); d.price(1e-6, 3); d.price(1e-7, 4);
  assert.equal(d.engine.snapshot().brain.champion, null); assert.equal(store.get('champion'), null);
});

test('a coin that cannot be sold is not bought', async () => {
  for (const sell of [async () => null, async () => { throw new Error('down'); }, async (m, tokens) => tokens * 1e-6 * 0.5]) { const d = desk({ sell }); await d.ready(); assert.equal(d.engine.snapshot().open.length, 0); }
});
const mini = (o) => ({ id: 'BRAIN', name: 'Brain', job: 'learn', color: '#f6abd0', does: 'Decides.', ...o });
const says = (score, verdict, details) => () => ({ score, verdict, confidence: 1, evidence: ['test'], details });
test('a mini bot can stop a buy, but cannot make one', async () => {
  const no = desk({ bots: [mini({ review: says(1, 'SKIP') })] }); await no.ready(); assert.equal(no.engine.snapshot().open.length, 0);
  const yes = desk({ chain: { mintOff: false }, bots: [mini({ review: says(10, 'BUY') })] }); await yes.ready(); assert.equal(yes.engine.snapshot().open.length, 0);
});
test('a mini bot can suggest a size, inside the hard limits', async () => {
  const d = desk({ bots: [mini({ id: 'SIZE', review: says(5, 'SIZE_OK', { sizeSol: 50 }) })] }); await d.ready(); assert.equal(d.engine.snapshot().open[0].sol, 0.25);
});
test('a mini bot can sell early, and its scores are remembered', async () => {
  const d = desk({ bots: [mini({ id: 'EXIT', review: says(4, 'HOLD'), watch: says(1, 'SELL_ALL') })] }); await d.ready(); d.price(1e-6, 3); await d.engine.watchHeld(); d.price(1e-6, 3);
  assert.equal(d.store.trades()[0].why, 'bot'); d.price(1e-6, 1300); assert.equal(d.store.rows()[0].x['bot:EXIT'], 4);
});
test('an early sale is compared with holding to the plan', async () => {
  const d = desk({ bots: [mini({ id: 'EXIT', watch: says(1, 'SELL_ALL') })] }); await d.ready(); d.price(1e-6, 3); await d.engine.watchHeld(); d.price(1e-6, 3);
  assert.equal(d.store.early().length, 0); d.price(2.5e-6, 4);
  const [t] = d.store.early(); assert.equal(t.bot, 'EXIT'); assert.ok(t.pct < 0 && t.held > 100, JSON.stringify(t));
});
test('a trade remembers what every bot said, and the coin is remembered with its creator', async () => {
  let heard; const d = desk({ bots: [mini({ id: 'FLOW', review: (i) => { heard = i.history; return { score: 8, verdict: 'STRONG', confidence: 1, evidence: [] }; } })] });
  d.store.saveCoins([{ mint: 'past', sym: 'P', name: 'Past', dev: 'DEV1', born: 1, first: 1, last: 2, stage: 'new', guard: 'safe', why: '', links: {}, firstMcap: 1, peakMcap: 9000, lowAfterPeak: 1, lastMcap: 1, worst2m: 90, rugged: true }]);
  await d.ready(); d.price(1e-6, 3); d.price(1e-7, 6); d.engine.watchCoins();
  assert.equal(heard.creator.rugs, 1); assert.deepEqual(JSON.parse(d.store.trades()[0].said).FLOW, { verdict: 'STRONG', score: 8 });
  assert.equal(d.store.history({ mint: 'next', dev: 'DEV1', name: '', links: {}, first: 9e12 }).creator.rugs, 2);
  d.price(1e-7, 1300); assert.equal(d.store.rows()[0].said.FLOW, 'STRONG');
});
const buzzing = (o = {}) => ({ ...noBuzz, on: true, look: () => (o.report ? { BUZZ: o.report } : {}), ...o });
const said = (verdict, details = {}) => ({ score: verdict === 'HOT' ? 9 : 1, verdict, confidence: 0.9, evidence: ['why'], details });
test('a Grok warning stops a buy, but a Grok favourite cannot get past safety', async () => {
  let d = desk({ buzz: buzzing({ report: said('AVOID_ENTRY'), veto: () => ({ id: 'BUZZ', why: 'fake tech' }) }) }); await d.ready(); assert.equal(d.engine.snapshot().open.length, 0);
  d = desk({ chain: { freezeOff: false }, buzz: buzzing({ report: said('HOT') }) }); await d.ready(); assert.equal(d.engine.snapshot().open.length, 0);
});
test('fading attention sells a held coin early, and holding is still measured', async () => {
  let bad = null; const d = desk({ buzz: buzzing({ sell: () => bad }) }); await d.ready(); d.price(1e-6, 3); await d.engine.watchHeld(); assert.equal(d.engine.snapshot().open.length, 1);
  bad = 'attention is fading'; await d.engine.watchHeld(); d.price(1e-6, 3); assert.equal(d.engine.snapshot().open.length, 0); assert.equal(d.store.trades()[0].bot, 'BUZZ');
});
test('real news gives a practice trade more time, and the stop still works', async () => {
  const d = desk({ champion: null, buzz: buzzing({ report: said('HOT', { hold: true }) }) }); await d.ready();
  const o = d.engine.snapshot().open; if (o.length) { assert.equal(d.store.get('open')?.length || 0, 0); assert.equal(o[0].plan, 'Runner'); d.price(1e-6, 3); d.price(5e-7, 4); assert.equal(d.engine.snapshot().open.length, 0); assert.equal(d.store.trades()[0].why, 'stop'); } else assert.fail('no practice trade was made');
});
test('health follows wins and losses, stays within 0 and 100, and survives a restart', async () => {
  const lose = async (store) => { const d = desk({ store }); await d.ready(); d.price(1e-6, 3); d.price(1e-9, 4); return d; }, win = async (store) => { const d = desk({ store }); await d.ready(); d.price(1e-6, 3); d.price(2.5e-6, 4); return d; };
  let d = await lose(); assert.equal(d.engine.snapshot().health.v, 90); d.engine.stop(); // a total loss
  assert.equal(desk({ store: d.store }).engine.snapshot().health.v, 90);
  d = await win(); assert.deepEqual([d.engine.snapshot().health.v, d.engine.snapshot().health.won], [100, 1]);
  const s = openStore(':memory:'); s.set('health', { v: 0, won: 0, lost: 100 }); assert.equal((await lose(s)).engine.snapshot().health.v, 0);
  const u = openStore(':memory:'); u.set('health', { v: 40, won: 0, lost: 60 }); assert.equal((await win(u)).engine.snapshot().health.v, 40 + healthStep(u.trades()[0].pct));
});
test('practice does not go straight back into the same coin, not even after a restart', async () => {
  const d = desk({ champion: null }); await d.ready(); assert.equal(d.engine.snapshot().open.length, 1);
  d.price(1.05e-6, 3); d.price(4e-7, 4); assert.equal(d.store.trades()[0].why, 'stop'); assert.ok(d.store.trades()[0].best >= 0);
  const again = async (e) => { for (let i = 0; i < 5; i++) { e.price(4e-7, 59); e.price(4.4e-7 + i * 4e-8, 3); await e.engine.audits(); e.engine.readTape(); await new Promise((r) => setTimeout(r, 10)); } return e.engine.snapshot().open.length; };
  assert.equal(await again(d), 0); d.engine.stop();
  const r = desk({ champion: null, store: d.store }); await r.ready(); assert.equal(r.engine.snapshot().open.length, 0);
});
const model = (base, threshold) => ({ kind: 'model', id: 'own', name: 'Learned model', threshold, models: Object.fromEntries(['scalp', 'swing', 'runner'].map((p) => [p, { base, rate: 0.1, trees: [] }])) });
test('once it has learned, it stays out when it expects a loss', async () => {
  for (const [base, threshold, bought] of [[-5, -11, 0], [-5, null, 0], [3, -11, 1], [3, 4, 0]]) {
    const store = openStore(':memory:'); store.set('student', model(base, threshold)); const d = desk({ champion: null, store }); await d.ready(); assert.equal(d.engine.snapshot().open.length, bought, `${base} ${threshold}`);
  }
});
test('it relearns between exams without being graded', async () => {
  const store = openStore(':memory:'), names = ['age', 'mcap', 'ret10', 'ret30'];
  for (let i = 0; i < 131; i++) store.addMoment({ mint: `c${i}`, sym: 'c', t: i * 1000, end: i * 1000 + 500, safe: true, x: Object.fromEntries(names.map((f, j) => [f, (i * (j + 3)) % 17])), y: { scalp: i % 9 - 4, swing: i % 7 - 3, runner: i % 5 - 2 }, said: null });
  store.set('lastLessonCoins', 120); store.set('student', model(-5, null));
  const d = desk({ champion: null, store }); assert.equal(d.engine.relearn(), true);
  for (let i = 0; i < 100 && d.engine.snapshot().studying; i++) await new Promise((r) => setTimeout(r, 20));
  assert.notEqual(store.get('student').id, 'own'); assert.equal(store.lessons(5).length, 0); assert.equal(store.get('candidate') ?? null, null); assert.equal(d.engine.relearn(), false); d.engine.stop();
});
test('new pairs are never bought or studied, final stretch and migrated coins are', async () => {
  for (const champion of [always, null]) for (const [stage, progress, n] of [['new', 20, 0], ['new', null, 0], ['stretch', 55, 1], ['migrated', null, 1]]) {
    const d = desk({ champion, stage, progress }); await d.ready(); assert.equal(d.engine.snapshot().open.length, n, `${stage} ${progress}`);
    if (!n) { d.price(1e-6, 1300); assert.equal(d.store.count().n, 0); }
  }
});
const quitter = { id: 'q', margin: 0, passedAt: 0, models: Object.fromEntries(['scalp', 'swing', 'runner'].map((p) => [p, { base: -9, rate: 0.1, trees: [] }])) };
test('the balance ignores a seller that passed only one exam, practice tries it, and the result of holding is kept', async () => {
  for (const [state, champion, sold] of [[{ candidate: quitter }, always, 0], [{ active: quitter }, always, 1], [{ candidate: quitter }, null, 1]]) {
    const store = openStore(':memory:'); store.set('seller', { active: null, candidate: null, last: null, ...state });
    const d = desk({ champion, store }); await d.ready(); assert.equal(d.engine.snapshot().open.length, 1); d.price(1.05e-6, 16);
    assert.equal(store.trades().length, sold, JSON.stringify(Object.keys(state)));
    if (sold) { const t = store.trades()[0]; assert.equal(t.bot, 'SELLER'); assert.equal(t.why, 'bot'); d.price(1.05e-6, 260); assert.ok(store.trades()[0].held !== null); }
  }
});
test('a stop still works while a seller wants to hold, and followed coins leave checks behind', async () => {
  const keep = { ...quitter, models: Object.fromEntries(Object.entries(quitter.models).map(([k, m]) => [k, { ...m, base: 50 }])) };
  const store = openStore(':memory:'); store.set('seller', { active: keep, candidate: null, last: null });
  const d = desk({ store }); await d.ready(); d.price(1e-6, 30); d.price(0.7e-6, 4); assert.equal(store.trades()[0].why, 'stop');
  d.price(0.5e-6, 10); assert.ok(store.checkCount().n >= 2);
});
test('bigger wins and losses move health more, small ones by 1', () => {
  assert.deepEqual([50, 30, 10, 3, 140, -4, -12, -30, -100, 0].map(healthStep), [5, 3, 1, 1, 14, -1, -1, -3, -10, -1]);
});

test('coins 5 or more days old are never bought or studied, even when first seen at migration', async () => {
  for (const champion of [always, null]) for (const stage of ['stretch', 'migrated']) for (const [ageDays, n] of [[4.9, 1], [5.01, 0], [300, 0]]) {
    const d = desk({ champion, stage, ageDays }); await d.ready(); assert.equal(d.engine.snapshot().open.length, n, `${stage} ${ageDays}`);
    if (!n) { d.price(1e-6, 1300); assert.equal(d.store.count().n, 0); }
  }
});
test('results from old coins are set aside once, and the exam stays the same distance away', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { DatabaseSync } = await import('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-age-')), file = path.join(dir, 'a.db');
  let s = openStore(file); for (let i = 0; i < 60; i++) s.addMoment({ mint: `c${i}`, sym: 'c', t: i * 10, end: i * 10 + 5, safe: true, x: { age: i % 3 ? 100 : 9000 }, y: { scalp: 1, swing: 1, runner: 1 }, said: null });
  s.addLesson({ at: 296 }); s.set('lastLessonCoins', 30); s.set('lastRefreshCoins', 60); s.close();
  const db = new DatabaseSync(file); db.exec('ALTER TABLE moments DROP COLUMN old; ALTER TABLE checks DROP COLUMN old'); db.close();
  s = openStore(file); assert.equal(s.count().coins, 40); assert.equal(s.rows().length, 40); assert.equal(s.setAside, 20);
  desk({ store: s }).engine.stop(); assert.equal(s.get('lastLessonCoins'), 20); assert.equal(s.get('lastRefreshCoins'), 30); s.close();
  s = openStore(file); assert.equal(s.setAside, 0); assert.equal(s.count().coins, 40); s.close(); fs.rmSync(dir, { recursive: true });
});

test('the practice balance counts past practice trades once, moves with new ones, and survives a restart', async () => {
  const store = openStore(':memory:'); store.addTrade({ book: 'practice', brain: 'x', mint: 'm', sym: 's', plan: 'swing', usd: 15, entry: 1, exit: 1, pct: -20, pnl: -3, opened: 1, closed: 2, why: 'stop' });
  store.addTrade({ book: 'balance', brain: 'x', mint: 'm', sym: 's', plan: 'swing', usd: 15, entry: 1, exit: 1, pct: 100, pnl: 15, opened: 1, closed: 2, why: 'target' });
  const d = desk({ champion: null, store }); await d.ready(); assert.equal(d.engine.snapshot().practiceMoney.curve.at(-1)[1], 9.97);
  d.price(1e-6, 3); d.price(1e-9, 4); const p = d.engine.snapshot().practiceMoney.v; assert.ok(p < 9.83 && p >= 9.8199, `practice ${p}`);
  assert.equal(d.engine.snapshot().equity, 10); d.engine.stop();
  const again = desk({ champion: null, store }); await again.ready(); again.engine.snapshot(); assert.equal(store.get('practice').curve.length, 2);
});

test('low health makes practice pickier', async () => {
  assert.deepEqual([100, 90, 60, 5].map(needed), [0, 0.5, 2, 2]);
  for (const [v, base, n] of [[100, 1, 1], [90, 1, 1], [70, 1, 0], [10, 3, 1]]) {
    const store = openStore(':memory:'); store.set('health', { v, won: 0, lost: 0, since: 1 }); store.set('student', model(base, null));
    const d = desk({ champion: null, store }); await d.ready(); assert.equal(d.engine.snapshot().open.length, n, `${v} ${base}`);
  }
});
test('at 0 health it dies, buys nothing even after a restart, and comes back after studying more coins', async () => {
  const store = openStore(':memory:'), add = (from, to) => { for (let i = from; i < to; i++) store.addMoment({ mint: `c${i}`, sym: 'c', t: i * 1000, end: i * 1000 + 500, safe: true, x: { age: i % 7, mcap: i % 5 }, y: { scalp: i % 9 - 4, swing: i % 7 - 3, runner: i % 5 - 2 }, said: null }); };
  add(0, 130); store.set('lastLessonCoins', 120); store.set('lastRefreshCoins', 130); store.set('health', { v: 4, won: 1, lost: 50, since: 1 });
  let d = desk({ store }); await d.ready(); d.price(1e-6, 3); d.price(1e-9, 4);
  let h = d.engine.snapshot().health; assert.equal(h.v, 0); assert.ok(h.dead); assert.equal(h.rest, 10); d.engine.stop();
  for (const champion of [always, null]) { store.set('champion', champion); const e = desk({ store, champion }); await e.ready(); assert.equal(e.engine.snapshot().open.length, 0); e.engine.stop(); }
  add(130, 140); d = desk({ champion: null, store }); assert.equal(d.engine.relearn(), true);
  for (let i = 0; i < 200 && d.engine.snapshot().studying; i++) await new Promise((r) => setTimeout(r, 20));
  h = d.engine.snapshot().health; assert.deepEqual([h.v, h.life, h.dead, h.lost], [100, 2, null, 0]); d.engine.stop();
});

test('mini brains with a vote can stop a practice buy, but never touch the balance', async () => {
  const no = { FLOW: { vote: true, brain: { base: 0, mid: 1, rate: 0.1, trees: [] } } }, bot = mini({ id: 'FLOW', review: says(5, 'OK') });
  for (const [champion, minis, n] of [[null, no, 0], [null, { FLOW: { ...no.FLOW, vote: false } }, 1], [always, no, 1]]) {
    const store = openStore(':memory:'); store.set('minis', minis); const d = desk({ champion, store, bots: [bot] }); await d.ready(); assert.equal(d.engine.snapshot().open.length, n);
  }
});
