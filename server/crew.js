// The rules for Grokbot's mini bots: format, time limit, vetoes, records. crew-host.js runs them in a locked process.
import { createMemory } from './memory.js';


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

export function createCrew(list = [], problems = [], memoryFor = () => createMemory()) {
  const bots = [], state = new Map(), notebooks = new Map();
  for (const b of list) { const bad = checkBot(b) || (state.has(b.id) ? 'id is used twice' : null); if (bad) { problems.push(`${b?.id || 'a bot'}: ${bad}`); continue; } bots.push(b); notebooks.set(b.id, memoryFor(b.id)); state.set(b.id, { reports: 0, vetoes: 0, errors: 0, lastError: null, last: null }); }
  async function ask(b, method, input) {
    const s = state.get(b.id);
    try {
      const r = cleanReport(await inTime(Promise.resolve().then(() => b[method]({ ...structuredClone(input), memory: notebooks.get(b.id) })), LIMIT_MS));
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
    async watch(input) {
      const all = await Promise.all(bots.filter((x) => x.watch).map(async (b) => ({ id: b.id, r: await ask(b, 'watch', input) }))), out = all.find(({ r }) => r?.verdict === 'SELL_ALL');
      return out ? { id: out.id, why: out.r.evidence[0] || 'asked to sell' } : null;
    },
    close() {},
    info: (record = {}) => bots.map((b) => ({ id: b.id, name: b.name, job: b.job, color: b.color, does: b.does, author: b.author || 'Grokbot', ...state.get(b.id), record: record[b.id] || null }))
  };
}
/** Did selling early beat holding on to the plan? Both results come from the same real prices. */
export function earlyOf(trades, id, stats) {
  const mine = trades.filter((t) => t.bot === id), of = (f) => stats(mine.map((t) => ({ mint: t.mint, pct: f(t) })));
  const gain = of((t) => t.pct - t.held);
  return { trades: mine.length, coins: gain.coins, sold: of((t) => t.pct).avg, held: of((t) => t.held).avg, gain: gain.avg, low: gain.se === null ? null : gain.avg - 1.96 * gain.se };
}

/** Does a bot's opinion match what happened? Every studied coin counts, bought or not. Each coin counts once per verdict. */
export function recordOf(rows, id, stats) {
  const k = `bot:${id}`, out = (r) => ({ mint: r.mint, pct: (r.y.scalp + r.y.swing + r.y.runner) / 3 }), mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const has = rows.filter((r) => r.x[k] !== undefined), side = (f) => { const s = stats(has.filter(f).map(out)); return { coins: s.coins, avg: s.avg }; };
  const groups = new Map();
  for (const r of has) if (r.said?.[id]) (groups.get(r.said[id]) || groups.set(r.said[id], []).get(r.said[id])).push(r);
  const verdicts = [...groups].map(([verdict, g]) => { const s = stats(g.map(out)); return { verdict, score: mean(g.map((r) => r.x[k])), coins: s.coins, avg: s.avg, se: s.se }; }).sort((a, b) => b.score - a.score);
  return { moments: has.length, coins: stats(has.map(out)).coins, high: side((r) => r.x[k] >= 7), low: side((r) => r.x[k] <= 3), verdicts, helps: opinion(verdicts) };
}
/** Compares the kindest and the harshest verdict that each have enough coins. */
export function opinion(verdicts, need = 20) {
  const enough = verdicts.filter((v) => v.coins >= need && v.se !== null);
  if (enough.length < 2) return { state: verdicts.length === 1 && verdicts[0].coins >= need ? 'same' : 'early' };
  const a = enough[0], b = enough.at(-1), gap = a.avg - b.avg, wide = 1.96 * Math.hypot(a.se, b.se);
  return { state: gap - wide > 0 ? 'helps' : gap + wide < 0 ? 'backwards' : 'unclear', gap, wide, best: a.verdict, worst: b.verdict };
}
