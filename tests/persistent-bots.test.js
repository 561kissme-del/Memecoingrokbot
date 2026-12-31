import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadCrew } from '../server/crew-host.js';
import { createMemory } from '../server/memory.js';
import { openStore } from '../server/store.js';
import memoryBot from '../bots/memory.js';
import narrative from '../bots/narrative.js';
import trend from '../bots/trend.js';
import brain from '../bots/brain.js';

const h = (seen, rugs = 0) => ({ seen, rugs, migrated: 0, bestPeak: null });
const coin = (mint, o = {}) => ({ mint, name: 'Moon Cat', sym: 'MCAT', stage: 'stretch', links: { x: 'https://x.com/mooncat' }, ...o });

test('MEMORY keeps unknown history separate, cautions on single crashes and blocks only clear cases', () => {
  const ask = (history) => memoryBot.review({ coin: coin('new'), history });
  assert.equal(ask(undefined).verdict, 'UNKNOWN');
  assert.equal(ask({ creator: null, sameName: h(0), sameLink: h(0) }).verdict, 'UNKNOWN');
  assert.equal(ask({ creator: h(2) }).verdict, 'PASS');
  assert.equal(ask({ creator: h(1, 1) }).verdict, 'CAUTION');
  assert.equal(ask({ creator: h(2, 2) }).verdict, 'BLOCK');
  assert.equal(ask({ creator: h(10, 2) }).verdict, 'CAUTION');
  assert.equal(ask({ sameName: h(3, 3) }).verdict, 'CAUTION');
  assert.equal(ask({ sameLink: h(3, 3) }).verdict, 'CAUTION');
  assert.equal(ask({ sameName: h(3, 3), sameLink: h(2, 2) }).verdict, 'BLOCK');
  const unknown = ask({});
  assert.equal(brain.review({ reports: { MEMORY: unknown, FLOW: { score: 9, verdict: 'STRONG', confidence: 1 } } }), null);
  const blocked = ask({ creator: h(2, 2) });
  assert.equal(brain.review({ reports: { MEMORY: blocked, FLOW: { score: 9, verdict: 'STRONG', confidence: 1 } } }).verdict, 'SKIP');
});

test('NARRATIVE and TREND keep their memories when the locked process restarts', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'persistent-bots-'));
  const bots = path.join(d, 'bots');
  fs.mkdirSync(bots);
  fs.writeFileSync(path.join(d, 'package.json'), '{"type":"module"}');
  for (const f of ['narrative.js', 'trend.js', 'memory.js']) fs.copyFileSync(new URL(`../bots/${f}`, import.meta.url), path.join(bots, f));
  const file = path.join(d, 'x.db');
  let store = openStore(file), crew = await loadCrew(bots, { notebook: store.notebook });
  const t = Date.now();
  try {
    for (const m of ['a', 'b', 'c']) await crew.review({ coin: coin(m), now: t, features: { ret180: 15 }, prices: [{ t, price: 1 }] });
    crew.close(); store.close();
    store = openStore(file); crew = await loadCrew(bots, { notebook: store.notebook });
    const r = await crew.review({ coin: coin('d'), now: t + 1000, features: { ret180: 12 }, history: { creator: h(2, 2) } });
    assert.equal(r.reports.NARRATIVE.verdict, 'WEAK');
    assert.match(r.reports.NARRATIVE.evidence.join(), /same name/);
    assert.match(r.reports.NARRATIVE.evidence.join(), /reuses a link/);
    assert.equal(r.reports.TREND.verdict, 'TRENDING');
    assert.equal(r.reports.TREND.details.peers, 3);
    assert.equal(r.veto.id, 'MEMORY');
    assert.equal(crew.info().reduce((n, b) => n + b.errors, 0), 0);
  } finally {
    crew.close(); store.close(); fs.rmSync(d, { recursive: true, force: true });
  }
});

test('saved bot memories ignore the same coin, expire and stay within limits', () => {
  const t = Date.now(), n = createMemory(), tr = createMemory();
  const first = narrative.review({ coin: coin('a'), now: t, memory: n });
  assert.deepEqual(narrative.review({ coin: coin('a'), now: t + 1, memory: n }), first);
  trend.review({ coin: coin('a'), now: t, features: { ret180: 20 }, memory: tr });
  assert.equal(trend.review({ coin: coin('a'), now: t + 1, features: { ret180: 20 }, memory: tr }).verdict, 'QUIET');
  const later = narrative.review({ coin: coin('b'), now: t + 6 * 3600_000 + 2, memory: n });
  assert.equal(later.verdict, 'HOT');

  const fresh = createMemory();
  for (let i = 0; i < 4; i++) trend.review({ coin: coin(`p${i}`), now: t - 3600_001, features: { ret180: 20 }, memory: fresh });
  const r = trend.review({ coin: coin('z'), now: t, features: { ret180: 20 }, memory: fresh });
  assert.equal(r.verdict, 'QUIET');
  assert.match(r.evidence.join(), /only 0 other/);

  const long = 'x'.repeat(5000);
  for (const mint of ['long1', 'long2', long]) {
    const c = coin(mint, { name: `${mint} cat`, links: { x: `${long}${mint.slice(0, 5)}`, web: long, telegram: long } });
    assert.ok(narrative.review({ coin: c, now: t, memory: n }));
    assert.ok(trend.review({ coin: c, now: t, features: { ret180: 20 }, memory: tr }));
    assert.ok(memoryBot.review({ coin: c, now: t, memory: createMemory(), prices: [{ price: 1 }] }));
  }
  const cap = createMemory();
  for (let i = 0; i < 1010; i++) narrative.review({ coin: coin(`SolanaMint${String(i).padStart(34, '0')}`), now: t + i, memory: cap });
  assert.equal(cap.size().keys, 1000);
  assert.ok(cap.size().bytes < 256 * 1024);
  assert.equal(cap.list('c:SolanaMint' + '0'.repeat(34)).length, 0);
});

test('MEMORY learns from other coins of a theme, counts each once and only warns', () => {
  const t = Date.now(), memory = createMemory();
  const ask = (mint, price, at = t, o = {}) => memoryBot.review({ coin: coin(mint, o), now: at, memory, prices: [{ t: at, price }] });
  for (let i = 0; i < 10; i++) ask(`a${i}`, 1);
  for (let i = 0; i < 10; i++) {
    ask(`a${i}`, 0.7, t + 4 * 60_000);
    ask(`a${i}`, 0.5, t + 5 * 60_000);
  }
  const r = ask('next', 1, t + 6 * 60_000);
  assert.equal(r.verdict, 'CAUTION');
  assert.deepEqual(r.details, { theme: 'animals', observed: 10, fell: 10 });
  assert.equal(ask('self', 1, t + 6 * 60_000).details.observed, 10);
  assert.equal(ask('a0', 0.5, t + 6 * 60_000).details.observed, 9);
  assert.equal(ask('other', 1, t + 6 * 60_000, { name: 'Trump', sym: 'MAGA' }).verdict, 'UNKNOWN');

  ask('migrating', 1, t);
  ask('migrating', 100, t + 4 * 60_000, { stage: 'migrated' });
  ask('late', 1, t);
  ask('late', 0.1, t + 61 * 60_000);
  assert.equal(ask('end', 1, t + 62 * 60_000).details.observed, 10);
});
