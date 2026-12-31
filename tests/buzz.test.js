import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuzz, matchTopic, weigh } from '../server/buzz.js';
import { createGrok } from '../server/grok.js';
import { openStore } from '../server/store.js';

const facts = (o = {}) => ({ people: 'some', direction: 'steady', crowd: 'real', meme: 'known', catalyst: { kind: 'none', stage: 'none', what: '', url: '' }, tech: { claims: false, state: 'unknown', original: 'unknown', what: '', url: '' }, warning: { kind: 'none', what: '', url: '' }, summary: 'ok', sure: 0.8, ...o });
const answer = (data, { usd = 0.1, links = [] } = {}) => ({ ok: true, status: 200, json: async () => ({ usage: { cost_in_usd_ticks: usd * 1e10 }, citations: links, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] }) });
const Q = { system: 's', question: 'q', schema: {}, name: 'n', tools: [] };
const grok = (send, o = {}) => createGrok({ key: 'secret-key', store: openStore(':memory:'), maxUsd: 1.5, maxCalls: 240, send, ...o });

test('without a key nothing is ever sent', async () => {
  let n = 0; const g = grok(async () => { n++; }, { key: '' });
  assert.equal(await g.ask(Q), null); assert.equal(n, 0); assert.equal(g.status().state, 'nokey');
});
test('the daily cap holds, survives a restart and resets the next day', async () => {
  let n = 0, t = Date.UTC(2027, 0, 1, 5); const store = openStore(':memory:'), make = () => grok(async () => { n++; return answer({ a: 1 }, { usd: 0.19 }); }, { store, now: () => t });
  let g = make(); for (let i = 0; i < 30; i++) await g.ask(Q);
  assert.ok(g.status().usd <= 1.5); assert.equal(n, 7); assert.equal(g.status().state, 'spent');
  g = make(); assert.equal(await g.ask(Q), null); t += 86_400_000; assert.ok(await g.ask(Q));
});
test('the call cap holds too', async () => { let n = 0; const g = grok(async () => { n++; return answer({}, { usd: 0.001 }); }, { maxCalls: 3 }); for (let i = 0; i < 9; i++) await g.ask(Q); assert.equal(n, 3); });
test('money is set aside while a call runs, and stays spent if it never answers', async () => {
  let fail; const g = grok(() => new Promise((_, no) => { fail = no; })); const p = g.ask(Q);
  assert.equal(g.status().usd, 0.2); assert.equal(await g.ask(Q), null); fail(new Error('timeout')); assert.equal(await p, null); assert.equal(g.status().usd, 0.2);
});
test('an expensive answer makes the next one set more aside', async () => { let n = 0; const g = grok(async () => { n++; return answer({}, { usd: 0.8 }); }); await g.ask(Q); await g.ask(Q); assert.equal(n, 1); });
test('a refused key stops the calls and is never shown', async () => {
  let n = 0; const g = grok(async () => { n++; return { ok: false, status: 401, text: async () => 'bad key secret-key' }; });
  await g.ask(Q); await g.ask(Q); assert.equal(n, 1); assert.equal(g.status().usd, 0); assert.ok(!JSON.stringify(g.status()).includes('secret-key'));
});
test('a claim needs a link that Grok really found', () => {
  const news = { catalyst: { kind: 'big_account', stage: 'fresh', what: 'A big post', url: 'https://twitter.com/someone/status/12?s=20' } };
  assert.equal(weigh(facts(news)).details.hold, false);
  const real = weigh(facts({ ...news, people: 'many', direction: 'growing' }), ['https://x.com/i/status/12']); assert.equal(real.details.hold, true); assert.equal(real.verdict, 'HOT');
  const fake = { tech: { claims: true, state: 'false', original: 'no', what: 'No product', url: 'https://a.com/x' } };
  assert.notEqual(weigh(facts(fake)).verdict, 'AVOID_ENTRY'); assert.equal(weigh(facts(fake), ['https://a.com/x']).verdict, 'AVOID_ENTRY');
  assert.notEqual(weigh(facts({ ...fake, sure: 0.3 }), ['https://a.com/x']).verdict, 'AVOID_ENTRY');
  const unproven = { tech: { claims: true, state: 'unproven', original: 'unknown', what: '', url: '' } }; assert.ok(weigh(facts(unproven)).score < weigh(facts()).score);
});
test('odd answers do no harm', () => { for (const v of [{}, { sure: 'x', people: 7, catalyst: null, tech: null, warning: null }, { sure: 99 }]) { const r = weigh(v); assert.ok(r.score >= 0 && r.score <= 10 && r.confidence <= 1); assert.notEqual(r.verdict, 'AVOID_ENTRY'); } });
test('coins are matched to trends by whole words', () => {
  const t = [{ name: 'Mars', stage: 'rising', words: ['mars'] }]; assert.equal(matchTopic({ name: 'Mars Dog', sym: 'MD' }, t).name, 'Mars'); assert.equal(matchTopic({ name: 'Marshmallow', sym: 'M' }, t), null);
});
test('one market question serves every coin, and a coin is looked up once', async () => {
  let t = Date.UTC(2027, 0, 1, 5); const asked = [], store = openStore(':memory:');
  const send = async (_, o) => { const b = JSON.parse(o.body); asked.push(b.text.format.name); return b.text.format.name === 'market' ? answer({ topics: [{ name: 'Mars', words: ['Mars', 'coin'], stage: 'rising', why: 'landing', url: 'https://n.com/1' }, { name: 'Made up', words: ['zzz'], stage: 'rising', why: '', url: 'https://no.com' }] }, { links: ['https://n.com/1'] }) : answer(facts({ direction: asked.length > 2 ? 'fading' : 'growing' })); };
  const b = createBuzz({ grok: grok(send, { store, now: () => t }), store, now: () => t }), coin = { mint: 'A', name: 'Mars Coin', sym: 'MARS', bornAt: t };
  assert.equal(await b.tick(), true); assert.equal(await b.tick(), false); assert.deepEqual(b.topics().map((x) => [x.name, x.words]), [['Mars', ['mars']]]);
  assert.equal(b.look(coin).META.verdict, 'RISING'); assert.equal(b.look({ mint: 'B', name: 'Other', sym: 'O' }).META.verdict, 'NO_TREND');
  assert.ok(await b.check(coin)); t += 10 * 60_000; assert.equal(await b.check(coin), null); assert.equal(b.sell('A'), null);
  await b.check(coin, { again: true }); assert.match(b.sell('A'), /fading/); assert.deepEqual(asked, ['market', 'coin', 'coin']);
});
