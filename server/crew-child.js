// Runs inside the locked process. It can read /bots and /server, and nothing else: no network, no writing, no programs, no settings.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkBot, createCrew } from './crew.js';
import { createMemory } from './memory.js';

const at = (file) => process.send({ at: file }); // tells the parent which bot is busy, so a stuck one can be named
process.on('uncaughtException', () => {});
process.on('unhandledRejection', () => {});
process.on('disconnect', () => process.exit());

process.once('message', async ({ dir, files, notes = {} }) => {
  const list = [], problems = [];
  let written = []; // what the bots wrote down; the app saves it, because nothing in here can
  const memoryFor = (id) => createMemory(notes[id], (k, v, expires) => written.push([id, k, v, expires]));
  for (const f of files) {
    at(f);
    try {
      const b = (await import(pathToFileURL(path.join(dir, f)))).default, bad = checkBot(b);
      if (bad) { problems.push(`${f}: ${bad}`); continue; }
      const named = (method) => (typeof b[method] === 'function' ? (input) => { at(f); const out = b[method](input); at(null); return out; } : undefined);
      list.push({ ...b, review: named('review'), watch: named('watch') });
    } catch (e) { problems.push(`${f}: ${String(e?.message).slice(0, 200)}`); }
    at(null);
  }
  const crew = createCrew(list, problems, memoryFor);
  process.on('message', async ({ id, method, input }) => {
    let out = null;
    try { out = method === 'review' ? (await crew.review(input)).reports : await crew.watch(input); } catch { /* the parent treats null as no answer */ }
    const notes2 = written; written = [];
    process.send({ id, out, info: crew.info(), notes: notes2 });
  });
  process.send({ ready: true, info: crew.info(), problems });
});
