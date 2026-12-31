// Grokbot's mini bots. Each is one file in /bots. How to write one: bots/README.md
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const JOBS = ['find', 'safety', 'flow', 'learn', 'buy', 'sell'];
export const VETO = ['BLOCK', 'SKIP', 'NO_TRADE', 'AVOID_ENTRY'];
const LIMIT_MS = 1500;

export function checkBot(b) {
  if (!b || typeof b !== 'object') return 'needs "export default { ... }"';
  if (!/^[A-Z][A-Z0-9_]{1,15}$/.test(b.id || '')) return 'id must be capitals, like FLOW';
  if (typeof b.name !== 'string' || !b.name.trim() || typeof b.does !== 'string') return 'needs a name and a "does" sentence';
  if (!JOBS.includes(b.job)) return `job must be one of ${JOBS.join(', ')}`;
  if (!/^#[0-9a-f]{6}$/i.test(b.color || '')) return 'color must look like #8fdcec';
  if (typeof b.review !== 'function' && typeof b.watch !== 'function') return 'needs a review() or watch() function';
  return null;
}
export function cleanReport(r) {
  if (r === null || r === undefined) return null;
  if (!Number.isFinite(r.score) || r.score < 0 || r.score > 10) throw new Error('score must be 0 to 10');
  if (typeof r.verdict !== 'string') throw new Error('verdict is missing');
  if (!Number.isFinite(r.confidence) || r.confidence < 0 || r.confidence > 1) throw new Error('confidence must be 0 to 1');
  return { score: r.score, verdict: r.verdict.slice(0, 20), confidence: r.confidence, evidence: (Array.isArray(r.evidence) ? r.evidence : []).slice(0, 8).map((e) => String(e).slice(0, 160)), details: r.details && typeof r.details === 'object' ? r.details : {} };
}
const inTime = (p, ms) => { let timer; return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`took longer than ${ms} ms`)), ms); })]).finally(() => clearTimeout(timer)); };

export function createCrew(list = [], problems = []) {
  const bots = [], state = new Map();
  for (const b of list) { const bad = checkBot(b) || (state.has(b.id) ? 'id is used twice' : null); if (bad) { problems.push(`${b?.id || 'a bot'}: ${bad}`); continue; } bots.push(b); state.set(b.id, { reports: 0, vetoes: 0, errors: 0, lastError: null, last: null }); }
  async function ask(b, method, input) {
    const s = state.get(b.id);
    try {
      const r = cleanReport(await inTime(Promise.resolve().then(() => b[method](structuredClone(input))), LIMIT_MS));
      if (r) { s.reports++; s.last = { sym: input.coin.sym, mint: input.coin.mint, score: r.score, verdict: r.verdict }; }
      return r;
    } catch (e) { s.errors++; s.lastError = String(e.message).slice(0, 160); return null; }
  }
  return {
    bots, problems, get size() { return bots.length; },
    /** Everyone looks at once; bots marked "last" then see what the others said. */
    async review(input) {
      const reports = {};
      const round = async (team) => { const seen = { ...reports }; await Promise.all(team.map(async (b) => { const r = await ask(b, 'review', { ...input, reports: seen }); if (r) reports[b.id] = r; })); };
      const able = bots.filter((b) => b.review);
      await round(able.filter((b) => !b.last)); await round(able.filter((b) => b.last));
      const veto = Object.entries(reports).find(([, r]) => VETO.includes(r.verdict));
      if (veto) state.get(veto[0]).vetoes++;
      return { reports, veto: veto ? { id: veto[0], why: veto[1].evidence[0] || veto[1].verdict } : null };
    },
    /** Bots watching a held coin may sell early. They can never stop a stop. */
    async watch(input) { for (const b of bots.filter((x) => x.watch)) { const r = await ask(b, 'watch', input); if (r?.verdict === 'SELL_ALL') return { id: b.id, why: r.evidence[0] || 'asked to sell' }; } return null; },
    info: (record = {}) => bots.map((b) => ({ id: b.id, name: b.name, job: b.job, color: b.color, does: b.does, author: b.author || 'Grokbot', ...state.get(b.id), record: record[b.id] || null }))
  };
}
export async function loadCrew(dir) {
  const list = [], problems = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort() : []) {
    try { const m = await import(pathToFileURL(path.join(dir, f))); const bad = checkBot(m.default); if (bad) problems.push(`${f}: ${bad}`); else list.push(m.default); } catch (e) { problems.push(`${f}: ${e.message}`); }
  }
  return createCrew(list, problems);
}

/** Did a bot's high scores really do better than its low ones? Each coin counts once per side. */
export function recordOf(rows, id, stats) {
  const k = `bot:${id}`, out = (r) => ({ mint: r.mint, pct: (r.y.scalp + r.y.swing + r.y.runner) / 3 });
  const has = rows.filter((r) => r.x[k] !== undefined), hi = stats(has.filter((r) => r.x[k] >= 7).map(out)), lo = stats(has.filter((r) => r.x[k] <= 3).map(out));
  return { moments: has.length, high: { coins: hi.coins, avg: hi.avg }, low: { coins: lo.coins, avg: lo.avg } };
}
