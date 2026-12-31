import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngine } from '../server/engine.js';
import { noBuzz } from '../server/buzz.js';
import { createCrew } from '../server/crew.js';
import { loadStrategy } from '../server/strategy.js';
import { WSOL } from '../server/solana.js';
import { openStore } from '../server/store.js';

const MINT = 'FakeMint1pump';
const always = { kind: 'idea', id: 'always', name: 'Always', plan: 'swing', when: [['age', '>', -1]], addedAt: 0 };
function desk({ champion = always, audit = {}, chain = {}, bots = [], buzz = noBuzz, sell = async (m, tokens) => tokens * 1e-6 * 0.98, store = openStore(':memory:') } = {}) {
  let t = 1_800_000_000_000, hooks, l = 30;
  const added = [];
  if (champion) store.set('champion', champion);
  const feed = { start() {}, stop() {}, add: (m, mig) => added.push([m, mig]), drop() {}, setHot() {}, fast: () => false, accounts: () => 1, status: () => ({ live: true, watching: 1 }) };
  const engine = createEngine({ store, strategy: loadStrategy(new URL('../strategy', import.meta.url).pathname), crew: createCrew(bots), buzz, quote: sell, chainFacts: async (ms) => new Map(ms.map((m) => [m.mint, { mintOff: true, freezeOff: true, risky: [], devPct: 1, ...chain }])), getIdeas: () => ({ ideas: [], problems: [] }), now: () => t, makeFeed: (h) => { hooks = h; return feed; },
    ask: async () => [{ id: WSOL, usdPrice: 100 }, { id: MINT, symbol: 'FAKE', dev: 'DEV1', holderCount: 50, liquidity: 9000, audit: { topHoldersPercentage: 20, devBalancePercentage: 1, devMints: 1, ...audit } }] });
  const price = (p, seconds = 1) => { for (let i = 0; i < seconds; i++) { t += 1000; l += i % 2 ? -0.4 : 0.6; hooks.onPrice(MINT, t, p, l, false); } };
  const ready = async () => { hooks.onCreate({ mint: MINT, symbol: 'FAKE', name: 'Fake' }); price(1e-6, 39); price(champion ? 1e-6 : 1.05e-6); await engine.audits(); engine.readTape(); await new Promise((r) => setTimeout(r, 15)); };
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
