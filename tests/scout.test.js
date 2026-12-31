import { matchTopic } from '../server/buzz.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuzz } from '../server/buzz.js';
import { createGrok } from '../server/grok.js';
import { createScout, readScout } from '../server/scout.js';
import { openStore } from '../server/store.js';

const T = Date.UTC(2027, 0, 1, 5), A = 'So11111111111111111111111111111111111111112', B = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const coin = (o = {}) => ({ address: A, people: 'many', direction: 'growing', crowd: 'real', meme: 'fresh', catalyst: { kind: 'none', stage: 'none', what: '', url: '' }, tech: { claims: false, state: 'unknown', original: 'unknown', what: '', url: '' }, warning: { kind: 'none', what: '', url: '' }, summary: '', sure: 0.9, ...o });
const file = (o = {}) => ({ at: new Date(T).toISOString(), topics: [{ name: 'Mars', words: ['mars', 'coin', 'x'], stage: 'rising', why: 'landing', url: 'https://x.com/a/status/1' }], coins: [coin()], ...o });
const web = (body, status = 200) => async () => ({ status, ok: status < 300, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const scam = coin({ address: B, warning: { kind: 'scam_reports', what: 'Reports', url: 'https://x.com/b/status/2' } });

test('praise from the scout never lifts a coin, a linked warning blocks it', () => {
  const r = readScout(file({ coins: [coin({ catalyst: { kind: 'news', stage: 'fresh', what: 'n', url: 'https://n.com' } }), scam] }), T);
  assert.equal(r.coins.get(A).score, 5); assert.equal(r.coins.get(A).details.hold, false); assert.equal(r.coins.get(B).verdict, 'AVOID_ENTRY');
  assert.notEqual(readScout(file({ coins: [{ ...scam, warning: { kind: 'scam_reports', what: 'x', url: '' } }] }), T).coins.get(B).verdict, 'AVOID_ENTRY');
});
test('odd entries are dropped and a broken file is refused', () => {
  const r = readScout(file({ topics: [null, { name: 'n' }, { name: 'No link', words: ['a'], stage: 'rising', url: 'javascript:1' }, ...file().topics], coins: [null, {}, { address: '../x' }] }), T);
  assert.deepEqual(r.topics.map((t) => t.words), [['mars']]); assert.equal(r.coins.size, 0);
  for (const bad of [null, {}, file({ at: 'soon' }), file({ at: new Date(T + 3600_000).toISOString() }), file({ topics: 1 })]) assert.throws(() => readScout(bad, T));
});
test('results reach every coin without a key, and go stale by themselves', async () => {
  let t = T, body = file({ coins: [scam] }), status = 200; const store = openStore(':memory:');
  const scout = createScout({ now: () => t, get: (...a) => web(body, status)(...a) }), b = createBuzz({ grok: createGrok({ store, maxUsd: 1.5, maxCalls: 9 }), store, scout, now: () => t });
  await b.tick(); assert.equal(b.look({ mint: A, name: 'Mars Cat', sym: 'M' }).META.verdict, 'RISING');
  assert.equal(b.veto(b.look({ mint: B, name: 'x', sym: 'x' })).id, 'BUZZ'); assert.ok(b.sell(B));
  t += 50 * 60_000; status = 500; await b.tick(); assert.equal(b.fresh(B), null); assert.equal(b.topics().length, 1); // GitHub is down: the last good file still counts for a while
  t += 80 * 60_000; await b.tick(); assert.deepEqual(b.look({ mint: A, name: 'Mars Cat', sym: 'M' }), {}); assert.equal(b.status().scout.old, true);
});
test('a missing or broken file changes nothing', async () => { for (const get of [web('', 404), web('{oops'), web('9'.repeat(300_000)), async () => { throw new Error('offline'); }]) { const s = createScout({ get, now: () => T }); assert.equal(await s.tick(), false); assert.deepEqual(s.topics(), []); assert.ok(s.status().error); } });
test('trends match whole words and phrases, never parts of a word', () => {
  const topics = [{ name: 'New Year', stage: 'peaking', why: '', words: ['new year', '24/7'] }, { name: 'ETF', stage: 'rising', why: '', words: ['etf'] }];
  const hit = (name, sym) => matchTopic({ name, sym }, topics)?.name ?? null;
  assert.equal(hit('Happy NEW-YEAR 2027', 'HNY'), 'New Year'); assert.equal(hit('Cartoon 24/7', 'TOON'), 'New Year'); assert.equal(hit('Solana ETF', 'SETF'), 'ETF');
  assert.equal(hit('Wetfish', 'WET'), null); assert.equal(hit('Brand new', 'YEAR'), null); assert.equal(hit(null, undefined), null);
});
