// What Grokbot measures about a coin at the moment it could buy. The learner only ever sees these numbers.
export const FEATURES = {
  age: 'Coin age (minutes)', mcap: 'Market cap (USD)', ret10: 'Move in 10 s (%)', ret30: 'Move in 30 s (%)', ret60: 'Move in 1 min (%)',
  ret180: 'Move in 3 min (%)', fromHigh: 'Below its high (%)', fromLow: 'Above its low (%)', buy30: 'SOL bought in 30 s', sell30: 'SOL sold in 30 s',
  buyShare30: 'Share of buying, 30 s', buyShare120: 'Share of buying, 2 min', active30: 'Busy seconds in 30 s', speedUp: 'Volume speeding up',
  bigTrade: 'Biggest trade share', wobble: 'Price wobble', liquidity: 'SOL in the pool', migrated: 'Has migrated', topPct: 'Top holders (%)',
  devPct: 'Creator holds (%)', holders: 'Holders', botPct: 'Bots hold (%)', devMints: 'Coins by this creator', devRate: 'Creator success rate'
};
export const NAMES = Object.keys(FEATURES);

/** Price in effect `ms` ago. Null when the coin was not being watched yet. */
export function priceAt(s, t) {
  let lo = 0, hi = s.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? null : s[ans].p;
}

/** Net SOL flow per second, so a coin on the fast lane and one on the wide lane look the same. */
export function flows(s, from, to) {
  const buckets = new Map();
  for (let i = s.length - 1; i > 0 && s[i].t >= from; i--) {
    if (s[i].t > to || s[i].m !== s[i - 1].m) continue; // m changes at migration: that jump is not a trade
    const k = Math.floor(s[i].t / 1000);
    buckets.set(k, (buckets.get(k) || 0) + s[i].l - s[i - 1].l);
  }
  let buy = 0, sell = 0, big = 0, n = 0;
  for (const v of buckets.values()) { if (Math.abs(v) < 0.005) continue; n++; if (v > 0) buy += v; else sell -= v; big = Math.max(big, Math.abs(v)); }
  return { buy, sell, big, n };
}

const ret = (s, t, ms, p) => { const q = priceAt(s, t - ms); return q ? (p / q - 1) * 100 : -999; };

export function featuresOf(coin, t, solUsd) {
  const { s, audit } = coin;
  const last = s[s.length - 1];
  const p = last.p;
  const a = flows(s, t - 30_000, t), b = flows(s, t - 120_000, t);
  let hi = 0, lo = Infinity, sum = 0, n = 0, prev = null;
  for (const x of s) if (x.t >= t - 300_000) {
    hi = Math.max(hi, x.p); lo = Math.min(lo, x.p);
    if (x.t >= t - 60_000) { if (prev) { sum += Math.abs(x.p / prev - 1); n++; } prev = x.p; }
  }
  const vol = a.buy + a.sell, vol2 = b.buy + b.sell;
  const A = audit || {};
  const known = (v) => (Number.isFinite(v) ? v : -1);
  return {
    age: (t - coin.bornAt) / 60_000, mcap: p * 1e9 * solUsd, ret10: ret(s, t, 10_000, p), ret30: ret(s, t, 30_000, p), ret60: ret(s, t, 60_000, p),
    ret180: ret(s, t, 180_000, p), fromHigh: (1 - p / hi) * 100, fromLow: (p / lo - 1) * 100, buy30: a.buy, sell30: a.sell,
    buyShare30: vol ? a.buy / vol : 0.5, buyShare120: vol2 ? b.buy / vol2 : 0.5, active30: a.n, speedUp: vol2 ? (vol * 4) / vol2 : 0,
    bigTrade: vol ? a.big / vol : 0, wobble: n ? (sum / n) * 100 : 0, liquidity: last.l, migrated: coin.migrated ? 1 : 0, topPct: known(A.topPct),
    devPct: known(A.devPct), holders: known(A.holders), botPct: known(A.botPct), devMints: known(A.devMints),
    devRate: A.devMints > 0 ? (A.devMigrations || 0) / A.devMints : -1
  };
}
