import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT } from './config.js';
import { createBuzz } from './buzz.js';
import { loadCrew } from './crew-host.js';
import { createEngine } from './engine.js';
import { createGrok } from './grok.js';
import { loadIdeas } from './ideas.js';
import { writeReport } from './report.js';
import { openStore } from './store.js';
import { createScout } from './scout.js';
import { loadStrategy } from './strategy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
if (fs.existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));
const store = openStore(process.env.GROKBOT_DB || path.join(ROOT, 'data', 'grokbot.db'));
const KNOWLEDGE = process.env.GROKBOT_KNOWLEDGE || path.join(ROOT, 'knowledge');
const report = () => { try { writeReport(KNOWLEDGE, engine.report()); } catch (e) { console.error('[report]', e.message); } };
const strategy = loadStrategy(path.join(ROOT, 'strategy')), crew = await loadCrew(process.env.GROKBOT_BOTS || path.join(ROOT, 'bots'), { notebook: store.notebook });
[...strategy.problems, ...crew.problems].forEach((p) => console.error(`[setup] ${p}`));
const wish = Number(process.env.GROK_DAILY_USD), { dailyLlmMaxUsd, dailyLlmMaxCalls } = strategy.limits;
const grok = createGrok({ key: (process.env.XAI_API_KEY || '').trim(), store, maxUsd: wish >= 0 && process.env.GROK_DAILY_USD ? Math.min(wish, dailyLlmMaxUsd) : dailyLlmMaxUsd, maxCalls: dailyLlmMaxCalls, model: process.env.GROK_MODEL || 'grok-4.7' });
delete process.env.XAI_API_KEY; // nothing else needs it
const engine = createEngine({ store, buzz: createBuzz({ grok, store, scout: createScout() }), strategy, crew, getIdeas: () => loadIdeas(path.join(ROOT, 'ideas'), store), onLesson: () => setTimeout(report, 3000) });
const screens = new Set();

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

const server = http.createServer((req, res) => {
  const host = `127.0.0.1:${PORT}`, local = [host, `localhost:${PORT}`];
  if (!local.includes(req.headers.host)) return json(res, 403, { error: 'Local use only.' });
  const url = new URL(req.url, `http://${host}`);
  if (req.method === 'POST') {
    if (req.headers.origin && !local.includes(req.headers.origin.replace('http://', ''))) return json(res, 403, { error: 'Local use only.' });
    if (url.pathname === '/api/kill') { engine.kill(url.searchParams.get('on') === '1'); return json(res, 200, { ok: true }); }
    return json(res, 404, { error: 'Not found.' });
  }
  if (url.pathname === '/api/state') return json(res, 200, engine.snapshot());
  if (url.pathname.startsWith('/api/coin/')) { const c = engine.coinDetail(url.pathname.slice(10)); return c ? json(res, 200, c) : json(res, 404, { error: 'Not watching that coin any more.' }); }
  if (url.pathname === '/api/live') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const past = engine.events(0);
    const s = { res, last: past.at(-1)?.id || 0 };
    res.write(`data: ${JSON.stringify({ state: engine.snapshot(), past: past.slice(-60), events: [], board: engine.board() })}\n\n`);
    screens.add(s);
    req.on('close', () => screens.delete(s));
    return;
  }
  const file = path.join(PUBLIC, path.normalize(url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return json(res, 404, { error: 'Not found.' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

let beat = 0;
const BOARD_EVERY = 6; // 1.2 seconds
const push = setInterval(() => {
  if (!screens.size) return;
  const state = ++beat % 3 === 0 ? engine.snapshot() : null; // events go out 5 times a second, the full state about twice
  const board = beat % BOARD_EVERY === 0 ? engine.board() : undefined;
  for (const s of screens) {
    const events = engine.events(s.last);
    if (!state && !board && !events.length) continue;
    if (events.length) s.last = events.at(-1).id;
    if (s.res.writableLength < 1e6) s.res.write(`data: ${JSON.stringify({ state, events, board })}\n\n`);
  }
}, 200);

server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Grokbot may already be running.` : e); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => { engine.start(); setInterval(report, 30 * 60_000).unref(); console.log(`Grokbot is running on http://localhost:${PORT}`); });
// A surprise in one place must not end a day of learning. It is written down and shown; a flood of them still stops the app.
const slips = [];
const slip = (e) => {
  const t = Date.now(); console.error('[slip]', e); slips.push(t); while (slips[0] < t - 60_000) slips.shift();
  if (slips.length > 30) { console.error('[slip] too many problems in a minute, stopping'); try { quit(); } finally { process.exit(1); } }
};
process.on('uncaughtException', slip);
process.on('unhandledRejection', slip);
const quit = () => { clearInterval(push); engine.stop(); crew.close(); store.close(); process.exit(0); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
