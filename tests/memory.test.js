import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadCrew } from '../server/crew-host.js';
import { opinion, recordOf } from '../server/crew.js';
import { follow } from '../server/history.js';
import { stats } from '../server/learner.js';
import { createMemory, MEMORY } from '../server/memory.js';
import { openStore } from '../server/store.js';

test('a notebook keeps, forgets and limits', () => {
  let t = 1000; const heard = [], m = createMemory([], (k, v) => heard.push([k, v]), () => t);
  m.set('a:1', { n: 1 }); m.set('a:2', [2], { ttlMs: 50 }); m.set('b', null);
  assert.deepEqual(m.get('a:1'), { n: 1 }); assert.deepEqual(m.list('a:').map((e) => e.key), ['a:1', 'a:2']); assert.equal(m.get('nope'), null);
  t += 60; assert.equal(m.get('a:2'), null); assert.deepEqual(heard.at(-1), ['a:2', undefined]);
  t += 31 * 86_400_000; assert.equal(m.get('a:1'), null); // never longer than 30 days
  assert.throws(() => m.set('x', 'y'.repeat(5000))); assert.throws(() => m.set('', 1)); assert.throws(() => m.set('x', undefined)); assert.throws(() => m.set('x', 1, { ttlMs: -1 }));
  for (let i = 0; i < MEMORY.maxKeys + 5; i++) m.set(`k${i}`, i); assert.equal(m.size().keys, MEMORY.maxKeys); assert.equal(m.get('k4'), null); assert.equal(m.get('k5'), 5);
  const big = createMemory(); for (let i = 0; i < 200; i++) big.set(`k${i}`, 'z'.repeat(4000)); assert.ok(big.size().bytes <= MEMORY.maxBytes); assert.ok(big.get('k199'));
});
test('a crash inside two minutes is remembered, a slow slide is not', () => {
  const run = (prices, step) => { const s = []; let m = null; prices.forEach((p, i) => { s.push({ t: i * step, p }); m = follow(m, s, i * step, 100); }); return m; };
  const crash = run([1e-7, 2e-7, 2e-7, 4e-8], 10_000); assert.equal(crash.rugged, true); assert.ok(Math.abs(crash.peakMcap - 20_000) < 1); assert.ok(Math.abs(crash.lowAfterPeak - 4000) < 1);
  assert.equal(run([2e-7, 1.6e-7, 1.3e-7, 1e-7, 8e-8, 6e-8, 4e-8], 60_000).rugged, false);
  assert.equal(run([3e-8, 5e-9], 10_000).rugged, false); // too small to count
  assert.equal(run([2e-7, 4e-8, 2e-7], 10_000).rugged, true); // once is enough
});
const coin = (mint, o = {}) => ({ mint, sym: 'S', name: 'Moon Cat', dev: 'DEV', born: 1, first: 100, last: 200, stage: 'new', guard: 'safe', why: '', links: { x: 'https://x.com/mooncat/' }, said: null, firstMcap: 5000, peakMcap: 9000, lowAfterPeak: 1000, lastMcap: 1000, worst2m: 80, rugged: true, ...o });
test('a creator, a copied name and a reused link are recognised, never counting the coin itself', () => {
  const s = openStore(':memory:'); s.saveCoins([coin('old'), coin('older', { rugged: false, stage: 'migrated', first: 50, name: 'Other', links: {} })]);
  const h = s.history({ mint: 'new', dev: 'DEV', name: 'MOON-CAT', links: { x: 'http://www.x.com/MoonCat?s=1', web: null }, first: 500 });
  assert.equal(h.creator.seen, 2); assert.equal(h.creator.rugs, 1); assert.equal(h.creator.migrated, 1); assert.equal(h.creator.coins[0].rugged, true);
  assert.equal(h.sameName.rugs, 1); assert.equal(h.sameLink.rugs, 1);
  assert.equal(s.history({ mint: 'old', dev: 'DEV', name: 'Moon Cat', links: {}, first: 100 }).sameName.seen, 0);
  assert.equal(s.history({ mint: 'x', dev: null, name: '', links: {}, first: 1 }).creator, null);
  s.saveCoins([coin('old', { rugged: false, peakMcap: 7000, lastMcap: 10 })]); // watched again after a restart: the past is not wiped
  const again = s.history({ mint: 'new', dev: 'DEV', name: '', links: {}, first: 500 }).creator; assert.equal(again.rugs, 1); assert.equal(again.bestPeak, 9000);
});
test('a bot remembers through a crash and a restart, and cannot flood the memory', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-')), file = path.join(d, 'x.db'); fs.writeFileSync(path.join(d, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(d, 'count.js'), `export default { id: 'COUNT', name: 'Count', job: 'flow', color: '#ffffff', does: 'Counts.', review({ coin, memory }) { const n = (memory.get('n') || 0) + 1; memory.set('n', n); if (coin.sym === 'FLOOD') for (let i = 0; i < 5000; i++) memory.set('f' + i, i); if (coin.sym === 'LOOP') while (true); return { score: 5, verdict: 'X', confidence: 1, evidence: [String(n)] }; } };`);
  fs.writeFileSync(path.join(d, 'other.js'), `export default { id: 'OTHER', name: 'Other', job: 'flow', color: '#ffffff', does: 'Looks.', review({ memory }) { return { score: 5, verdict: 'X', confidence: 1, evidence: [String(memory.get('n'))] }; } };`);
  let store = openStore(file), crew = await loadCrew(d, { notebook: store.notebook }); const ask = async (sym) => (await crew.review({ coin: { sym, mint: 'm' } })).reports;
  await ask('A'); const two = await ask('A'); assert.equal(two.COUNT.evidence[0], '2'); assert.equal(two.OTHER.evidence[0], 'null');
  crew.close(); store.close(); store = openStore(file); crew = await loadCrew(d, { notebook: store.notebook });
  assert.equal((await ask('A')).COUNT.evidence[0], '3');
  await ask('FLOOD'); assert.ok(store.notebook.load().COUNT.length <= MEMORY.maxKeys);
  crew.close(); store.close();
});
test('a bot is judged by what followed its verdicts', () => {
  const rows = Array.from({ length: 120 }, (_, i) => { const good = i % 2 === 0, y = (good ? 5 : -20) + (i % 7); return { mint: `m${i}`, x: { 'bot:B': good ? 8 : 2 }, y: { scalp: y, swing: y, runner: y }, said: { B: good ? 'YES' : 'NO' } }; });
  const r = recordOf(rows, 'B', stats); assert.deepEqual(r.verdicts.map((v) => [v.verdict, v.coins]), [['YES', 60], ['NO', 60]]); assert.equal(r.helps.state, 'helps');
  assert.equal(recordOf(rows.map((q) => ({ ...q, x: { 'bot:B': 10 - q.x['bot:B'] } })), 'B', stats).helps.state, 'backwards');
  assert.equal(recordOf(rows.slice(0, 20), 'B', stats).helps.state, 'early'); assert.equal(opinion([]).state, 'early');
});
