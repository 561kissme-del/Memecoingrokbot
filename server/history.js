// What Grokbot remembers about coins and creators. Written by the app; the mini bots only get to read it.
export const RUG = { drop: 70, withinMs: 120_000, fromMcap: 5000 }; // lost 70% or more inside two minutes, from $5K or more
export const nameKey = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const linkKey = (url) => String(url || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');

/** Adds the latest prices to what is known about a coin. s: [{ t, p }], in SOL. */
export function follow(past, s, t, solUsd) {
  const last = s.at(-1), usd = (p) => p * 1e9 * solUsd;
  if (!last || !solUsd) return past;
  const m = past || { firstMcap: usd(last.p), peakMcap: 0, lowAfterPeak: null, rugged: false, ruggedAt: null, worst2m: 0 };
  let high = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    high = Math.max(high, s[i].p);
    if (s[i].t < t - RUG.withinMs) break; // the price in effect when the window opened still counts
  }
  const now = usd(last.p), drop = high > 0 ? 100 * (1 - last.p / high) : 0;
  const since = s.filter((v) => v.t > (m.readAt || 0));
  for (const v of since) { const c = usd(v.p); if (c > m.peakMcap) { m.peakMcap = c; m.lowAfterPeak = c; } else m.lowAfterPeak = Math.min(m.lowAfterPeak ?? c, c); }
  m.readAt = last.t; m.lastMcap = now; m.worst2m = Math.max(m.worst2m, drop);
  if (!m.rugged && drop >= RUG.drop && usd(high) >= RUG.fromMcap) { m.rugged = true; m.ruggedAt = t; }
  return m;
}
