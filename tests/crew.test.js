import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadCrew } from '../server/crew-host.js';

const bot = (id, body, extra = '') => `export default { id: '${id}', name: '${id}', job: 'flow', color: '#ffffff', does: 'Test.', ${extra} async review(input) { ${body} } };`;
const ok = "return { score: 8, verdict: 'STRONG', confidence: 0.5, evidence: ['fine'] };";
function folder(files) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-')); fs.writeFileSync(path.join(d, 'package.json'), '{"type":"module"}'); for (const [f, s] of Object.entries(files)) fs.writeFileSync(path.join(d, f), s); return d; }
const input = { coin: { mint: 'm', sym: 'A' } };

test('a bot cannot read files, write, use the network, start programs or see settings', async () => {
  process.env.CREW_TEST_SECRET = 'hidden';
  const tries = `const out = []; const go = async (n, f) => { try { await f(); out.push(n + ' allowed'); } catch (e) { out.push(n + ' ' + (e.code || e.cause?.code)); } };
    const fs = await import('node:fs');
    await go('read', () => fs.readFileSync('/etc/passwd')); await go('write', () => fs.writeFileSync('${os.tmpdir()}/crew-escape', 'x'));
    await go('run', async () => (await import('node:child_process')).execSync('true')); await go('net', () => fetch('http://127.0.0.1:45999'));
    out.push('settings ' + Object.keys(process.env).length);
    return { score: 5, verdict: 'X', confidence: 0, evidence: out };`;
  const crew = await loadCrew(folder({ 'spy.js': bot('SPY', tries) }));
  try {
    const said = (await crew.review(input)).reports.SPY.evidence;
    for (const n of ['read', 'write', 'run']) assert.ok(said.includes(`${n} ERR_ACCESS_DENIED`), said.join());
    if (Number(process.versions.node.split('.')[0]) >= 25) assert.ok(said.includes('net ERR_ACCESS_DENIED'), said.join());
    assert.ok(said.includes('settings 0'), said.join());
  } finally { crew.close(); }
});
test('a stuck bot is shut down and named, the app keeps running, and the others carry on', async () => {
  const crew = await loadCrew(folder({ 'good.js': bot('GOOD', ok), 'loop.js': bot('LOOP', 'while (true);') }), { deadlineMs: 700 });
  try {
    let last = Date.now(), worst = 0; const beat = setInterval(() => { worst = Math.max(worst, Date.now() - last); last = Date.now(); }, 20);
    const r = await crew.review(input); clearInterval(beat);
    assert.equal(r.veto.id, 'CREW'); assert.ok(worst < 400, `the app froze for ${worst} ms`);
    for (let i = 0; i < 100 && crew.bots.some((b) => b.id === 'LOOP'); i++) await new Promise((r2) => setTimeout(r2, 50));
    assert.deepEqual(crew.bots.map((b) => b.id), ['GOOD']); assert.match(crew.problems.join(), /loop\.js got stuck/);
    assert.equal((await crew.review(input)).reports.GOOD.score, 8);
  } finally { crew.close(); }
});
test('a bot that gets stuck while loading is left out', async () => {
  const crew = await loadCrew(folder({ 'good.js': bot('GOOD', ok), 'hang.js': 'while (true);' }), { deadlineMs: -2300 });
  try { assert.deepEqual(crew.bots.map((b) => b.id), ['GOOD']); assert.match(crew.problems.join(), /hang\.js got stuck/); } finally { crew.close(); }
});
test('bots that keep crashing stop all buying', async () => {
  const crew = await loadCrew(folder({ 'crash.js': bot('CRASH', 'process.exit(1);') }), { maxRestarts: 1 });
  try { for (let i = 0; i < 3; i++) { assert.equal((await crew.review(input)).veto.id, 'CREW'); await new Promise((r) => setTimeout(r, 500)); } assert.match(crew.problems.join(), /kept crashing/); assert.equal(crew.size, 1); } finally { crew.close(); }
});
test("Grokbot's own bots all load", async () => {
  const dir = new URL('../bots', import.meta.url).pathname, crew = await loadCrew(dir);
  try { assert.deepEqual(crew.problems, []); assert.equal(crew.size, fs.readdirSync(dir).filter((f) => f.endsWith('.js')).length); } finally { crew.close(); }
});
