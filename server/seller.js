// Learning when to sell. While a coin is followed, the bot notes at set times what it looks like, what selling
// right then would pay, and later how holding to the plan ended. From that it learns whether holding is still worth it.
// It can only sell EARLIER than the plan. Stops, targets and time limits stay in sim.js and always work.
import { COST, LEARN, PLAN_IDS } from './config.js';
import { NAMES } from './features.js';
import { predict, split, stats, train } from './learner.js';

export const CHECKS = [10, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 960]; // seconds after the buy
export const SELL = { firstCoins: 100, retireAfter: 20 };
const POSITION = ['heldFor', 'gain', 'best', 'givenBack'];
export const SELL_NAMES = [...NAMES, ...POSITION];

/** The number of the check that is due now, or null. Checks missed while waiting are skipped, never made up. */
export function dueCheck(sim, t, done = -1) {
  if (sim.entry === null) return null;
  let k = -1;
  while (k + 1 < CHECKS.length && t - sim.openedAt >= CHECKS[k + 1] * 1000) k++;
  return k > done ? k : null;
}

/** How the trade stands, next to the coin's own measurements. */
export function position(sim, t, price) {
  return { heldFor: Math.round((t - sim.openedAt) / 1000), gain: (price / sim.entry - 1) * 100, best: (sim.peak / sim.entry - 1) * 100, givenBack: (1 - price / sim.peak) * 100 };
}

/** Would this seller sell now? Never on a plan it has not learned. */
export function wantsOut(seller, plan, x) { const m = seller?.models?.[plan]; return Boolean(m) && predict(m, x) < -seller.margin; }

// One path is one pretend trade: a moment followed with one plan, with its checks in order.
function pathsOf(rows) {
  const by = new Map();
  for (const r of [...rows].sort((a, b) => a.k - b.k)) for (const plan of PLAN_IDS) {
    if (r.y[plan] === undefined) continue; // this plan had already ended
    const id = `${r.mint} ${r.t} ${plan}`;
    (by.get(id) || by.set(id, { mint: r.mint, plan, held: r.y[plan], checks: [] }).get(id)).checks.push(r);
  }
  return [...by.values()];
}
const run = (paths, out) => paths.map((p) => { const c = p.checks.find((r) => out(p, r)); return { mint: p.mint, held: p.held, pct: c ? c.sell : p.held, early: Boolean(c) }; });
const avgOf = (res) => stats(res).avg;

/** What selling everything at one fixed time would have made. A learned seller must beat the best of these too. */
export function bestClock(rows) {
  const paths = pathsOf(rows); let best = null;
  for (let k = 0; k < CHECKS.length; k++) { const avg = avgOf(run(paths, (p, r) => r.k >= k)); if (!best || avg > best.avg) best = { k, avg }; }
  return best?.k ?? 0;
}

export function judgeSeller(seller, rows) {
  const paths = pathsOf(rows), res = run(paths, (p, r) => wantsOut(seller, p.plan, r.x)), clock = run(paths, (p, r) => r.k >= seller.clock);
  const g = stats(res.map((r) => ({ mint: r.mint, pct: r.pct - r.held })));
  return { coins: g.coins, gain: g.avg, se: g.se, gainNoBest: g.avgNoBest, sold: avgOf(res), held: avgOf(res.map((r) => ({ ...r, pct: r.held }))), clock: avgOf(clock), early: res.length ? res.filter((r) => r.early).length / res.length : 0 };
}
const good = (j, coins, z) => j.coins >= coins && j.gainNoBest > 0 && j.sold > j.clock && j.se !== null && j.gain - z * j.se > 0;
export const sellerPasses = (j) => good(j, LEARN.minPickCoins, 1.28);
export const sellerConfirms = (j) => good(j, LEARN.second.coins, LEARN.second.z);

/** One lesson. A new seller sits the first exam; one that passed it is judged once more, on newer coins only. */
export function sellerLesson({ rows, candidate = null, active = null, now }) {
  const coins = new Set(rows.map((r) => r.mint)).size;
  if (coins < SELL.firstCoins) return null;
  if (active) return { at: now, coins, active, candidate: null, first: null, second: null };
  if (candidate) {
    const j = judgeSeller(candidate, rows.filter((r) => r.t > candidate.passedAt)), done = j.coins >= LEARN.second.coins, passed = done && sellerConfirms(j);
    return { at: now, coins, active: passed ? candidate : null, candidate: done ? null : candidate, first: null, second: { ...j, done, passed } };
  }
  const { teach, tune, exam } = split(rows), models = {};
  for (const plan of PLAN_IDS) {
    const mine = teach.filter((r) => r.y[plan] !== undefined).map((r) => ({ mint: r.mint, x: r.x, y: { more: r.y[plan] - r.sell } })); // what holding on earned, compared with selling right then
    if (new Set(mine.map((r) => r.mint)).size >= 30) models[plan] = train(mine, 'more', { names: SELL_NAMES }).model;
  }
  const fresh = { id: `seller-${now}`, madeAt: now, models, clock: bestClock(tune), margin: 0 };
  let best = null;
  for (const margin of [0, 2, 5]) { const j = judgeSeller({ ...fresh, margin }, tune); if (!best || j.sold > best.sold) best = { margin, sold: j.sold }; }
  fresh.margin = best.margin;
  const j = judgeSeller(fresh, exam), passed = sellerPasses(j);
  return { at: now, coins, active: null, candidate: passed ? { ...fresh, passedAt: now } : null, first: { ...j, passed }, second: null };
}

/** Follows one moment and collects its checks. `price` moves on every tick. */
export function noteCheck(m, t, price, netNow, measure) {
  const lead = m.sims[PLAN_IDS.find((p) => m.y[p] === undefined && m.sims[p].sellAt === null)];
  m.checks ||= []; m.k ??= -1;
  for (const c of m.checks) if (c.sell === null && t >= c.t + COST.delayMs) c.sell = netNow(m.sims[PLAN_IDS[0]]); // an order takes a second to land, here too
  if (!lead) return;
  const k = dueCheck(lead, t, m.k);
  if (k === null) return;
  m.k = k;
  m.checks.push({ k, t, sell: null, x: { ...measure(), ...position(lead, t, price) }, plans: PLAN_IDS.filter((p) => m.y[p] === undefined && m.sims[p].sellAt === null) });
}
/** The finished checks of a moment, ready to store. */
export const finishedChecks = (m) => (m.checks || []).filter((c) => c.sell !== null).map((c) => ({ k: c.k, sell: c.sell, x: c.x, y: Object.fromEntries(c.plans.map((p) => [p, m.y[p]])) }));
