// A small brain for each mini bot. It learns from how coins turned out, but only sees what its own job covers.
// It gets a vote on practice buys once it has sorted good coins from bad ones on coins it had never seen.
// It can only stop a buy. The safety checks and the fixed blocks in the bots stay as they are.
import { MINIS } from './config.js';
import { predict, stats, train } from './learner.js';

const SEES = {
  FLOW: ['buy30', 'sell30', 'buyShare30', 'buyShare120', 'active30', 'speedUp', 'bigTrade'],
  SCAN: ['age', 'mcap', 'liquidity', 'migrated', 'active30'],
  RUG: ['topPct', 'devPct', 'holders', 'botPct', 'devMints', 'devRate'],
  SIZE: ['wobble', 'liquidity', 'mcap', 'bigTrade'],
  MEMORY: ['devMints', 'devRate'],
  TREND: ['bot:META'],
  BRAIN: ['bot:FLOW', 'bot:RUG', 'bot:SCAN', 'bot:NARRATIVE', 'bot:TREND', 'bot:MEMORY']
};
/** What a bot's brain looks at: its own score, and the facts its job is about. */
export const seesOf = (id) => [...(SEES[id] || []), `bot:${id}`];
const knows = (x, id) => x[`bot:${id}`] !== undefined;
const only = (r, keys) => ({ ...r, x: Object.fromEntries(keys.filter((k) => r.x[k] !== undefined).map((k) => [k, r.x[k]])) });
const coinsIn = (rows) => new Set(rows.map((r) => r.mint)).size;

function fit(rows, keys) {
  const { model } = train(rows.map((r) => only(r, keys)), MINIS.plan, { names: keys.filter((k) => !k.startsWith('bot:')) });
  const scores = rows.map((r) => predict(model, r.x)).sort((a, b) => a - b);
  return { ...model, mid: scores[scores.length >> 1] };
}
const likes = (brain, x) => predict(brain, x) > brain.mid;

/** Teaches every bot, and checks each one on later coins than it learned from. */
export function teachMinis(rows, ids) {
  const out = {};
  for (const id of ids) {
    const mine = rows.filter((r) => knows(r.x, id)), coins = coinsIn(mine);
    if (coins < MINIS.minCoins) { out[id] = { coins, need: MINIS.minCoins, vote: false }; continue; }
    const keys = seesOf(id), first = new Map();
    for (const r of mine) first.set(r.mint, Math.min(first.get(r.mint) ?? Infinity, r.t));
    const starts = [...first.values()].sort((a, b) => a - b), cuts = MINIS.tests.map((q) => starts[Math.floor(q * starts.length)]), good = [], bad = [];
    cuts.forEach((from, i) => {
      const past = mine.filter((r) => first.get(r.mint) < from && r.end < from), next = mine.filter((r) => first.get(r.mint) >= from && first.get(r.mint) < (cuts[i + 1] ?? Infinity));
      if (!past.length) return;
      const b = fit(past, keys);
      for (const r of next) (likes(b, r.x) ? good : bad).push({ mint: r.mint, pct: r.y[MINIS.plan] });
    });
    const g = stats(good), b = stats(bad), gap = g.avg - b.avg, wide = g.se === null || b.se === null ? null : MINIS.z * Math.hypot(g.se, b.se);
    out[id] = { coins, liked: g.avg, disliked: b.avg, likedCoins: g.coins, dislikedCoins: b.coins, gap, wide, vote: wide !== null && Math.min(g.coins, b.coins) >= MINIS.minSide && gap > wide, brain: fit(mine, keys) };
  }
  return out;
}

/** The votes of every bot that earned one: { yes: [ids], no: [ids], ok }. A tie stops the buy, no voters lets it pass. */
export function voteOf(minis, x) {
  const yes = [], no = [];
  for (const [id, m] of Object.entries(minis || {})) if (m.vote && knows(x, id)) (likes(m.brain, x) ? yes : no).push(id);
  return { yes, no, ok: !yes.length && !no.length ? true : yes.length > no.length };
}
