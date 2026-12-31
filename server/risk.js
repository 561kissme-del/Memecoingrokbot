// The last gate before the balance is used. Plain code: no bot, lesson or idea can get around it.
export function newBook(start, t) { return { unit: 'SOL', cash: start, peak: start, day: new Date(t).toISOString().slice(0, 10), dayStart: start, curve: [[t, start]], lastTrade: 0, tokens: {}, killed: null }; }

/** Trips the kill switch when the account has fallen too far. Only the owner can switch it back. */
export function watchDrawdown(book, equity, limits, t) {
  book.peak = Math.max(book.peak, equity);
  if (!book.killed && equity < book.peak * (1 - limits.maxDrawdownPct / 100)) { book.killed = { at: t, why: `the balance fell ${limits.maxDrawdownPct}% from its best` }; return true; }
  return false;
}

export function gate({ t, book, equity, held, mint, want, depth, priceAge, limits, sizing }) {
  const no = (why) => ({ ok: false, why });
  if (book.killed) return no('the kill switch is on');
  if (!(priceAge <= limits.maxFailingPriceAgeSeconds * 1000)) return no('its price is too old');
  if (equity < book.dayStart * (1 - limits.dailyLossLimitPct / 100)) return no("today's loss limit is reached");
  if (held.length >= limits.maxOpenPositions) return no(`${limits.maxOpenPositions} coins are already held`);
  if (t - book.lastTrade < limits.cooldownAfterTradeSeconds * 1000) return no('it just traded');
  const past = book.tokens[mint];
  if (past && t - past.t < (past.stop ? limits.cooldownAfterStopLossSeconds : limits.cooldownPerTokenSeconds) * 1000) return no('it traded this coin recently');
  const exposure = held.reduce((a, h) => a + h, 0);
  const sol = Math.min(want, limits.maxSolPerTrade, (equity * limits.maxPositionPctOfEquity) / 100, (equity * limits.maxTotalExposurePctOfEquity) / 100 - exposure, book.cash, (depth * (sizing.maxPositionPctOfPoolLiquidity ?? 1)) / 100);
  if (!(sol >= sizing.minPositionSol)) return no('the safe size is too small to trade');
  if (sol / depth > limits.maxSlippageBps / 10_000) return no('the pool is too thin');
  return { ok: true, sol };
}

export function remember(book, mint, t, stop = false) {
  book.lastTrade = t; book.tokens[mint] = { t, stop };
  for (const [k, v] of Object.entries(book.tokens)) if (t - v.t > 86_400_000) delete book.tokens[k];
}
