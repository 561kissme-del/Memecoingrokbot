import assert from 'node:assert/strict';
import test from 'node:test';
import { seesOf, teachMinis, voteOf } from '../server/minis.js';

let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rows = (n, result) => Array.from({ length: n }, (_, i) => { const x = { 'bot:RUG': 5, topPct: rnd() * 40, age: rnd() * 100, mcap: rnd() * 1e5 }, v = result(x); return { mint: `c${i}`, t: i * 1000, end: i * 1000 + 500, x, y: { scalp: v, swing: v, runner: v } }; });

test('a mini brain learns from results in its own field and earns a vote', () => {
  const m = teachMinis(rows(300, (x) => (x.topPct > 20 ? -20 : 5) + rnd() * 10), ['RUG']).RUG;
  assert.equal(m.vote, true); assert.ok(m.gap > 10);
  assert.deepEqual(voteOf({ RUG: m }, { 'bot:RUG': 5, topPct: 35 }), { yes: [], no: ['RUG'], ok: false });
  assert.equal(voteOf({ RUG: m }, { 'bot:RUG': 5, topPct: 5 }).ok, true);
});
test('a mini brain never sees what is not its job', () => {
  assert.ok(!seesOf('RUG').includes('age')); assert.deepEqual(seesOf('NEWBOT'), ['bot:NEWBOT']);
  const m = teachMinis(rows(300, (x) => (x.age > 50 ? -20 : 5) + rnd() * 10), ['RUG']).RUG;
  const used = (n) => (n.f ? [n.f, ...used(n.lo), ...used(n.hi)] : []); assert.ok(m.brain.trees.flatMap(used).every((f) => seesOf('RUG').includes(f)));
});
test('pure luck rarely earns a vote', () => {
  let votes = 0; for (let i = 0; i < 60; i++) votes += teachMinis(rows(200, () => rnd() * 60 - 35), ['RUG']).RUG.vote ? 1 : 0;
  assert.ok(votes <= 14, `${votes} of 60`); console.log(`# luck earned ${votes} of 60 votes`);
});
test('too few coins, no vote, a silent bot is not counted, and a tie stops the buy', () => {
  const few = teachMinis(rows(30, () => 1), ['RUG', 'FLOW']); assert.equal(few.RUG.vote, false); assert.equal(few.RUG.need, 60); assert.equal(few.FLOW.coins, 0);
  assert.deepEqual(voteOf(few, { 'bot:RUG': 5 }), { yes: [], no: [], ok: true }); assert.equal(voteOf(null, {}).ok, true);
  const say = (base, mid) => ({ vote: true, brain: { base, mid, rate: 0.1, trees: [] } }), m = { A: say(1, 0), B: say(0, 1) };
  assert.equal(voteOf(m, { 'bot:A': 1, 'bot:B': 1 }).ok, false); assert.equal(voteOf(m, { 'bot:A': 1 }).ok, true);
});
