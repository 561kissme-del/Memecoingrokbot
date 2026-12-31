// How Grokbot learns. Pure functions, no I/O.
// Rows are finished practice moments: { mint, t, end, x: {feature: number}, y: { scalp, swing, runner } } with results in % after costs.
import { LEARN, PLAN_IDS } from './config.js';
import { NAMES } from './features.js';

const CLIP = [-100, 150]; // one lucky 50x must not teach the whole model
const val = (x, f) => x[f] ?? -1; // a bot that said nothing counts as -1
const clip = (v) => Math.max(CLIP[0], Math.min(CLIP[1], v));

function edgesOf(rows, names, bins = 16) {
  return names.map((f) => {
    const v = rows.map((r) => val(r.x, f)).sort((a, b) => a - b), out = [];
    for (let i = 1; i < bins; i++) { const e = v[Math.floor((i * v.length) / bins)]; if (e !== out.at(-1) && e !== v[0]) out.push(e); }
    return out;
  });
}

/** Small boosted trees. Shallow and slow-learning on purpose: this data is mostly noise. */
export function train(rows, target, { trees = 50, depth = 2, rate = 0.06, minCoins = 12, l2 = 8, names: known = NAMES } = {}) {
  const names = [...known, ...new Set(rows.flatMap((r) => Object.keys(r.x).filter((k) => k.startsWith('bot:'))))];
  const per = new Map();
  for (const r of rows) per.set(r.mint, (per.get(r.mint) || 0) + 1);
  const w = rows.map((r) => 1 / per.get(r.mint)); // each coin counts once, however many moments it gave
  const y = rows.map((r) => clip(r.y[target]));
  const total = w.reduce((a, b) => a + b, 0);
  const base = y.reduce((a, v, i) => a + v * w[i], 0) / total;
  const edges = edgesOf(rows, names);
  const binned = names.map((f, j) => Uint8Array.from(rows, (r) => { const e = edges[j]; let b = 0; while (b < e.length && val(r.x, f) >= e[b]) b++; return b; }));
  const res = Float64Array.from(y, (v) => v - base);
  const gain = {}, model = { base, rate, trees: [] };
  const grow = (idx, d) => {
    let g = 0, h = 0;
    for (const i of idx) { g += res[i] * w[i]; h += w[i]; }
    const leaf = { v: g / (h + l2) };
    if (d === 0) return { node: leaf, leaves: [[idx, leaf.v]] };
    let best = null;
    for (let j = 0; j < names.length; j++) {
      const n = edges[j].length + 1;
      if (n < 2) continue;
      const G = new Float64Array(n), H = new Float64Array(n);
      for (const i of idx) { const b = binned[j][i]; G[b] += res[i] * w[i]; H[b] += w[i]; }
      let gl = 0, hl = 0;
      for (let b = 0; b < n - 1; b++) {
        gl += G[b]; hl += H[b];
        if (hl < minCoins || h - hl < minCoins) continue;
        const score = gl ** 2 / (hl + l2) + (g - gl) ** 2 / (h - hl + l2) - g ** 2 / (h + l2);
        if (score > 1e-9 && (!best || score > best.score)) best = { score, j, b };
      }
    }
    if (!best) return { node: leaf, leaves: [[idx, leaf.v]] };
    gain[names[best.j]] = (gain[names[best.j]] || 0) + best.score;
    const L = grow(idx.filter((i) => binned[best.j][i] <= best.b), d - 1), R = grow(idx.filter((i) => binned[best.j][i] > best.b), d - 1);
    return { node: { f: names[best.j], at: edges[best.j][best.b], lo: L.node, hi: R.node }, leaves: [...L.leaves, ...R.leaves] };
  };
  const all = rows.map((_, i) => i);
  for (let k = 0; k < trees; k++) {
    const { node, leaves } = grow(all, depth);
    for (const [idx, v] of leaves) for (const i of idx) res[i] -= rate * v;
    model.trees.push(node);
  }
  return { model, gain };
}

export function predict(model, x) {
  let v = model.base;
  for (let n of model.trees) { while (n.f) n = val(x, n.f) < n.at ? n.lo : n.hi; v += model.rate * n.v; }
  return v;
}

/** What a strategy would do at this moment: { plan, score, buy }. */
export function decide(brain, x) {
  if (brain.kind === 'idea') {
    const ok = brain.when.every(([f, op, v]) => (op === '>' ? val(x, f) > v : op === '<' ? val(x, f) < v : false));
    return { plan: brain.plan, score: ok ? 1 : 0, buy: ok };
  }
  let best = null;
  for (const plan of PLAN_IDS) { const score = predict(brain.models[plan], x); if (!best || score > best.score) best = { plan, score }; }
  return { ...best, buy: best.score > brain.threshold };
}

/** Results are averaged per coin first, because five buys of one coin are not five pieces of evidence. */
export function stats(results) {
  const by = new Map();
  for (const { mint, pct } of results) { const g = by.get(mint) || [0, 0]; g[0] += pct; g[1]++; by.set(mint, g); }
  const v = [...by.values()].map(([s, n]) => s / n);
  const n = v.length;
  if (!n) return { trades: 0, coins: 0, avg: 0, won: 0, se: null, avgNoBest: 0 };
  const avg = v.reduce((a, b) => a + b, 0) / n;
  const se = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - avg) ** 2, 0) / (n - 1) / n) : null;
  const top = Math.max(...v);
  return { trades: results.length, coins: n, avg, won: (100 * results.filter((r) => r.pct > 0).length) / results.length, se, avgNoBest: n > 1 ? (avg * n - top) / (n - 1) : 0 };
}

export function judge(brain, rows) {
  const picks = [], used = Object.fromEntries(PLAN_IDS.map((p) => [p, 0]));
  for (const r of rows) { const d = decide(brain, r.x); if (d.buy) { picks.push({ mint: r.mint, pct: r.y[d.plan] }); used[d.plan]++; } }
  // The coin flip: buy every one of the same moments, with the same mix of exits.
  const n = picks.length || 1;
  const flip = stats(rows.map((r) => ({ mint: r.mint, pct: picks.length ? PLAN_IDS.reduce((a, p) => a + (r.y[p] * used[p]) / n, 0) : PLAN_IDS.reduce((a, p) => a + r.y[p], 0) / PLAN_IDS.length })));
  return { ...stats(picks), flip: flip.avg, flipCoins: flip.coins, plans: used };
}

export const passes = (j) => j.coins >= LEARN.minPickCoins && j.avgNoBest > 0 && j.avg > j.flip && j.se !== null && j.avg - 1.28 * j.se > 0;

/** The second exam: only coins that appeared after the first pass, looked at once, with a higher bar. */
export const confirms = (j) => j.coins >= LEARN.second.coins && j.avgNoBest > 0 && j.avg > j.flip && j.se !== null && j.avg - LEARN.second.z * j.se > 0;

/** Oldest coins teach, the next ones set the bar, the newest ones are the exam and are never trained on. */
export function split(rows) {
  const first = new Map();
  for (const r of rows) first.set(r.mint, Math.min(first.get(r.mint) ?? Infinity, r.t));
  const starts = [...first.values()].sort((a, b) => a - b);
  const a = starts[Math.floor(starts.length * 0.55)], b = starts[Math.floor(starts.length * 0.75)];
  const at = (r) => first.get(r.mint);
  return {
    teach: rows.filter((r) => at(r) < a && r.end < a), // results that finished later would leak the future
    tune: rows.filter((r) => at(r) >= a && at(r) < b && r.end < b),
    exam: rows.filter((r) => at(r) >= b), examFrom: b
  };
}

export function lesson({ rows, champion, candidate = null, failed = {}, ideas = [], now }) {
  const { teach, tune, exam, examFrom } = split(rows);
  const models = {}, gains = {};
  for (const plan of PLAN_IDS) {
    const { model, gain } = train(teach, plan);
    models[plan] = model;
    for (const [f, g] of Object.entries(gain)) gains[f] = (gains[f] || 0) + g;
  }
  const student = { kind: 'model', id: `lesson-${now}`, name: 'Learned model', madeAt: now, trainedUntil: examFrom, models, threshold: Infinity };
  const scores = tune.map((r) => decide(student, r.x).score).sort((a, b) => a - b);
  let bar = null;
  for (const q of [0.5, 0.65, 0.8, 0.9, 0.95]) {
    const threshold = scores[Math.floor(q * scores.length)];
    const j = judge({ ...student, threshold }, tune);
    if (j.coins < 8) continue;
    const value = j.avgNoBest * Math.sqrt(j.coins);
    if (!bar || value > bar.value) bar = { threshold, value };
  }
  student.threshold = bar?.threshold ?? Infinity;
  const exams = [{ brain: student, ...judge(student, exam) }];
  for (const idea of ideas) {
    const fresh = rows.filter((r) => r.t > Math.max(idea.addedAt, failed[idea.id] || 0)); // an idea is judged only on coins seen after it was written, or after it last failed
    exams.push({ brain: idea, ...judge(idea, fresh) });
  }
  const reigning = champion ? judge(champion, exam.filter((r) => r.t > (champion.trainedUntil || champion.addedAt || 0))) : null;
  // One strategy at a time faces the second exam. It is judged once, so waiting for a lucky moment does not work.
  let winner = null, second = null, waiting = candidate;
  if (candidate) {
    const fresh = rows.filter((r) => r.t > candidate.passedAt), j = judge(candidate, fresh), old = champion && judge(champion, fresh);
    const done = j.coins >= LEARN.second.coins, gaveUp = !done && j.flipCoins >= LEARN.second.giveUpAfter;
    second = { id: candidate.id, name: candidate.name, ...j, done: done || gaveUp, passed: done && confirms(j) && !(old && old.coins >= 5 && old.avg >= j.avg) };
    if (second.passed) winner = candidate;
    if (second.done) waiting = null;
  }
  if (!waiting && !winner) {
    const best = exams.filter(passes).filter((e) => e.brain.id !== champion?.id && e.brain.id !== second?.id && (!reigning || reigning.coins < 5 || e.avg > reigning.avg)).sort((x, y) => y.avgNoBest - x.avgNoBest)[0];
    if (best) waiting = { ...best.brain, passedAt: now };
  }
  const sum = Object.values(gains).reduce((a, b) => a + b, 0) || 1;
  return {
    at: now, rows: rows.length, coins: new Set(rows.map((r) => r.mint)).size, examCoins: new Set(exam.map((r) => r.mint)).size,
    student, exams: exams.map(({ brain, ...j }) => ({ id: brain.id, name: brain.name, kind: brain.kind, author: brain.author, ...j, passed: passes(j) })), reigning,
    winner, candidate: waiting, second, matters: Object.entries(gains).map(([f, g]) => ({ f, share: g / sum })).sort((x, y) => y.share - x.share).slice(0, 8)
  };
}

/** Live proof, much stricter than an exam. */
export function proof(trades, flipAvg) {
  const s = stats(trades);
  const low = s.se === null ? null : s.avg - 1.96 * s.se;
  return { ...s, low, need: LEARN.proofTrades, proven: s.coins >= LEARN.proofTrades && low > 0 && s.avg > flipAvg };
}
