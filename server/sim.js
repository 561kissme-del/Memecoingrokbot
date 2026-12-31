// One pretend trade. Practice moments and balance trades both use this, so the lessons match what is traded.
import { COST } from './config.js';

export function openSim(plan, t, usd) { return { plan, usd, askedAt: t, entry: null, peak: 0, sellAt: null, why: null, seen: t }; }

export const costEachWay = (usd, depthUsd) => COST.pct + COST.flatUsd / usd + (depthUsd > 0 ? Math.min(0.5, usd / depthUsd) : 0);

/** Feed one observed price. Returns the finished result, or null while the trade is still open. */
export function stepSim(sim, t, price, depthUsd) {
  const gap = t - sim.seen;
  sim.seen = t;
  sim.worstGap = Math.max(sim.worstGap || 0, gap);
  if (sim.entry === null) {
    if (t < sim.askedAt + COST.delayMs) return null; // the order is still travelling
    Object.assign(sim, { entry: price, peak: price, openedAt: t, cost: costEachWay(sim.usd, depthUsd) });
    return null;
  }
  if (sim.sellAt !== null) {
    if (t < sim.sellAt) return null;
    return { pct: netPct(sim, price, depthUsd), exit: price, why: sim.why, closedAt: t };
  }
  sim.peak = Math.max(sim.peak, price);
  const { plan } = sim;
  const move = price / sim.entry - 1;
  if (move <= -plan.stop) sim.why = 'stop';
  else if (move >= plan.take) sim.why = 'target';
  else if (price <= sim.peak * (1 - plan.trail)) sim.why = 'trail';
  else if (t - sim.openedAt >= plan.maxMs) sim.why = 'time';
  if (sim.why) sim.sellAt = t + COST.delayMs; // selling takes just as long as buying
  return null;
}

export function netPct(sim, price, depthUsd) {
  if (sim.entry === null) return 0;
  const out = costEachWay(sim.usd, depthUsd);
  return ((price / sim.entry) * (1 - Math.min(0.9, sim.cost)) * (1 - Math.min(0.9, out)) - 1) * 100;
}
export const stopPrice = (sim) => (sim.entry === null ? null : Math.max(sim.entry * (1 - sim.plan.stop), sim.peak * (1 - sim.plan.trail)));
