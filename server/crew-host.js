// Keeps Grokbot's mini bots in a separate, locked process. A stuck bot is shut down and named; prices and sales never wait for it.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanReport, VETO } from './crew.js';
import { createMemory } from './memory.js';

const SERVER = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(SERVER);
const COUNTS = ['reports', 'errors', 'vetoes'];
const NO_ANSWER = { reports: {}, veto: { id: 'CREW', why: 'the mini bots did not answer' } }; // no answer is never a yes

export async function loadCrew(folder, { deadlineMs = 3500, maxRestarts = 5, calmMs = 3600_000, notebook = null } = {}) {
  const dir = fs.existsSync(folder) ? fs.realpathSync(folder) : folder;
  let files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort() : [];
  let child = null, busyFile = null, info = [], loadProblems = [], restarts = 0, crashedAt = 0, seq = 0, closed = false, down = false;
  const books = new Map(), saved = notebook?.load() || {};
  const bookOf = (id) => { if (!books.has(id)) books.set(id, createMemory(saved[id], (k, v, expires) => notebook?.save(id, k, v, expires))); return books.get(id); };
  /** Saves what the bots wrote down. Sizes and limits are checked again here. */
  function keep(notes) {
    if (!Array.isArray(notes)) return;
    for (const [id, k, v, expires] of notes.slice(-2000)) {
      if (!info.some((b) => b.id === id)) continue;
      try { if (v === undefined || v === null && !expires) bookOf(id).delete(k); else bookOf(id).set(k, v, { ttlMs: expires - Date.now() }); } catch { /* not saved */ }
    }
  }
  const off = [], waiting = new Map(), before = new Map(); // before: counts from earlier processes

  const notesNow = () => { for (const id of Object.keys(saved)) bookOf(id); return Object.fromEntries([...books].map(([id, b]) => [id, b.dump()])); };

  function start() {
    if (!files.length) { info = []; return Promise.resolve(); }
    return new Promise((done) => {
      const own = fork(path.join(SERVER, 'crew-child.js'), [], {
        env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        execArgv: ['--no-warnings', '--permission', '--max-old-space-size=256', ...[dir, `${dir}/*`, SERVER, `${SERVER}/*`, path.join(ROOT, 'package.json')].map((p) => `--allow-fs-read=${p}`)]
      });
      busyFile = null;
      const slow = setTimeout(() => stuck(own), deadlineMs + 3000);
      own.on('message', (m) => {
        if ('at' in m) { busyFile = m.at; return; }
        if (Array.isArray(m.info)) info = m.info;
        if (m.ready) { clearTimeout(slow); loadProblems = m.problems; child = own; done(); return; }
        keep(m.notes);
        const w = waiting.get(m.id);
        if (w) { waiting.delete(m.id); clearTimeout(w.timer); w.done(m.out); }
      });
      own.on('error', () => {});
      own.on('exit', () => {
        clearTimeout(slow);
        if (child === own) child = null;
        for (const w of waiting.values()) { clearTimeout(w.timer); w.done(undefined); }
        waiting.clear();
        for (const b of info) before.set(b.id, Object.fromEntries(COUNTS.map((k) => [k, (before.get(b.id)?.[k] || 0) + b[k]])));
        info = info.map((b) => ({ ...b, reports: 0, errors: 0, vetoes: 0 }));
        if (closed) { done(); return; }
        if (Date.now() - crashedAt > calmMs) restarts = 0; // only crashes close together count
        crashedAt = Date.now();
        if (++restarts > maxRestarts) { down = true; off.push('The mini bots kept crashing, so they are off until the next start. Nothing is bought while they are off.'); done(); return; }
        start().then(done);
      });
      own.send({ dir, files, notes: notesNow() }, () => {});
    });
  }
  /** Ends a frozen process. The bot that was running is left out from now on. */
  function stuck(own) {
    if (busyFile) { files = files.filter((f) => f !== busyFile); off.push(`${busyFile} got stuck, so it is off until the next start`); restarts--; }
    own.kill('SIGKILL');
  }
  function call(method, input) {
    if (!child?.connected) return Promise.resolve(undefined);
    const own = child, id = ++seq;
    return new Promise((done) => {
      waiting.set(id, { done, timer: setTimeout(() => setImmediate(() => { if (waiting.has(id) && child === own) stuck(own); }), deadlineMs) }); // if this side was the slow one, the answer is already here
      own.send({ id, method, input }, () => {});
    });
  }
  await start();
  const kill = () => { closed = true; child?.kill('SIGKILL'); };
  process.once('exit', kill);

  return {
    get bots() { return info; }, get size() { return down ? 1 : info.length; }, get problems() { return [...loadProblems, ...off]; },
    async review(input) {
      const out = await call('review', input);
      if (!out || typeof out !== 'object') return NO_ANSWER;
      const reports = {}; // checked again on this side: nothing from the locked process is trusted
      for (const b of info) { try { const r = cleanReport(out[b.id]); if (r) reports[b.id] = r; } catch { /* left out */ } }
      const veto = Object.entries(reports).find(([, r]) => VETO.includes(r.verdict));
      return { reports, veto: veto ? { id: veto[0], why: veto[1].evidence[0] || veto[1].verdict } : null };
    },
    async watch(input) { const out = await call('watch', input); return out && info.some((b) => b.id === out.id) ? { id: out.id, why: String(out.why).slice(0, 160) } : null; },
    info: (record = {}) => info.map((b) => ({ ...b, ...Object.fromEntries(COUNTS.map((k) => [k, b[k] + (before.get(b.id)?.[k] || 0)])), record: record[b.id] || null, notes: bookOf(b.id).size().keys })),
    close() { process.off('exit', kill); kill(); }
  };
}
