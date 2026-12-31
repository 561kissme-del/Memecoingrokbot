// Why did a trade lose? One plain reason for each, worked out from its real prices.
import { stats } from './learner.js';
export const REASONS = {
  gaveback: 'Was up enough to win, then fell back', fees: 'Went up, but less than the fees', flat: 'Hardly moved, so the fees ate it',
  crash: 'Crashed', slid: 'Slid down slowly'
};
const gross = (t) => (t.exit / t.entry - 1) * 100;

/** t: { pct, entry, exit, why, best }. best is the highest gain seen before fees, null for older trades. */
export function reasonOf(t) {
  if (t.pct > 0) return null;
  const g = gross(t), cost = g - t.pct;
  if (t.best !== null && t.best !== undefined && t.best > cost + 3) return 'gaveback';
  if (g > 0) return 'fees';
  if (t.why === 'stop' || g <= -15) return 'crash';
  return g > -4 ? 'flat' : 'slid';
}

export function lossesOf(trades) {
  const list = trades.filter((t) => t.entry > 0 && t.exit > 0), of = (rows, f) => stats(rows.map((t) => ({ mint: t.mint, pct: f(t) })));
  const lost = list.filter((t) => t.pct <= 0), total = lost.reduce((a, t) => a + t.pct, 0) || -1;
  const reasons = Object.keys(REASONS).map((id) => { const r = lost.filter((t) => reasonOf(t) === id), s = of(r, (t) => t.pct); return { id, text: REASONS[id], trades: r.length, coins: s.coins, avg: s.avg, share: r.reduce((a, t) => a + t.pct, 0) / total }; }).filter((r) => r.trades).sort((a, b) => b.share - a.share);
  return { trades: list.length, lost: lost.length, coins: of(list, (t) => t.pct).coins, before: of(list, gross).avg, after: of(list, (t) => t.pct).avg, reasons };
}
