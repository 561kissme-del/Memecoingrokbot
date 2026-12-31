// EXIT (seat: sell). Sells a held coin early when it turns, through watch().
// It only ever sells earlier. The stop, trail, target and time exits in server/sim.js
// run on every price and are not changed or delayed by this bot.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const share = (v) => num(v) && v >= 0 && v <= 1;
const pct = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

/** Reasons to leave now. Empty when the coin still looks fine. */
function turns({ features, trade }) {
  const f = features || {};
  const held = num(trade?.heldSeconds) ? trade.heldSeconds : 0;
  const pnl = num(trade?.pct) ? trade.pct : null;
  const ret10 = num(f.ret10) && f.ret10 !== -999 ? f.ret10 : null;
  const ret30 = num(f.ret30) && f.ret30 !== -999 ? f.ret30 : null;
  const buyShare = share(f.buyShare30) ? f.buyShare30 : null;
  const active = num(f.active30) && f.active30 >= 0 ? f.active30 : null;
  const buy = num(f.buy30) && f.buy30 >= 0 ? f.buy30 : null;
  const sell = num(f.sell30) && f.sell30 >= 0 ? f.sell30 : null;
  const why = [];

  // Give a new position a few seconds; the first ticks after a fill are noisy.
  if (held < 10) return { why, pnl, enough: ret10 !== null || buyShare !== null };

  // Quick reversal: a sharp drop in the last 10 s, confirmed by the 30 s move.
  if (ret10 !== null && ret10 <= -8 && (ret30 === null || ret30 < 0)) {
    why.push(`quick reversal: ${pct(ret10)} in 10 s${ret30 !== null ? `, ${pct(ret30)} in 30 s` : ''}`);
  }
  // Flow collapse: sellers took over while the price is falling.
  if (buyShare !== null && active !== null && active >= 4 && buyShare <= 0.25 && ret30 !== null && ret30 < 0) {
    why.push(`flow collapsed: only ${Math.round(buyShare * 100)}% of the last 30 s was buying${buy !== null && sell !== null ? ` (${buy.toFixed(2)} SOL bought, ${sell.toFixed(2)} SOL sold)` : ''}`);
  }
  // A winner giving back: in profit, but selling hard and dropping.
  if (pnl !== null && pnl >= 15 && ret10 !== null && ret10 <= -5 && buyShare !== null && buyShare < 0.4) {
    why.push(`up ${pct(pnl)} but turning: ${pct(ret10)} in 10 s with ${Math.round(buyShare * 100)}% buying`);
  }
  return { why, pnl, enough: ret10 !== null || buyShare !== null };
}

export default {
  id: 'EXIT',
  name: 'Exit',
  job: 'sell',
  color: '#ffbd8a',
  does: 'Sells a held coin early on a quick reversal or a collapse in buying. Never delays the hard stops.',
  author: 'Grok Bot',

  // review() scores the exit setup at a decision moment, so the learner can study it.
  review({ features }) {
    const f = features || {};
    const ret10 = num(f.ret10) && f.ret10 !== -999 ? f.ret10 : null;
    const buyShare = share(f.buyShare30) ? f.buyShare30 : null;
    if (ret10 === null && buyShare === null) return null;
    let score = 6;
    const evidence = [];
    if (ret10 !== null) { evidence.push(`moved ${pct(ret10)} in the last 10 s`); if (ret10 <= -8) score -= 3; else if (ret10 > 0) score += 1; }
    if (buyShare !== null) { evidence.push(`${Math.round(buyShare * 100)}% of the last 30 s was buying`); if (buyShare <= 0.25) score -= 2; else if (buyShare >= 0.6) score += 1; }
    score = Math.max(0, Math.min(10, score));
    return { score: Math.round(score * 10) / 10, verdict: 'HOLD', confidence: 0.4, evidence };
  },

  watch(input) {
    if (!input?.trade) return null;
    const { why, pnl, enough } = turns(input);
    if (!enough) return null;
    const held = num(input.trade.heldSeconds) ? Math.round(input.trade.heldSeconds) : null;
    const state = `${pnl !== null ? `trade at ${pct(pnl)} after costs` : 'trade result unknown'}${held !== null ? `, held ${held} s` : ''}`;
    if (why.length) return { score: 1, verdict: 'SELL_ALL', confidence: 0.6, evidence: [...why, state].slice(0, 8) };
    return { score: 6, verdict: 'HOLD', confidence: 0.4, evidence: [state, held !== null && held < 10 ? 'too early to judge a turn' : 'no quick reversal or flow collapse'] };
  }
};
