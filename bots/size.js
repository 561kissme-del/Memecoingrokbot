// SIZE (seat: buy). Suggests how much to buy. The suggestion goes in details.sizeSol,
// and the risk gate (server/risk.js) still cuts it to the hard limits. This bot can
// only make a buy smaller or stop it, never make it bigger than the limits.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const BASE_SOL = 0.15; // 1.5% of the 10 SOL starting balance, the v1 base size
const MAX_SOL = 0.25;  // hardLimits.maxSolPerTrade in strategy v1; the gate enforces the real limit

export default {
  id: 'SIZE',
  name: 'Size',
  job: 'buy',
  color: '#f6abd0',
  does: 'Suggests a buy size from price wobble and pool depth. The hard limits still cap it.',
  author: 'Grok Bot',

  review({ features, audit }) {
    const f = features || {};
    const a = audit && typeof audit === 'object' ? audit : {};
    const wobble = num(f.wobble) && f.wobble >= 0 ? f.wobble : null;
    const poolSol = num(f.liquidity) && f.liquidity >= 0 ? f.liquidity : null; // SOL in the pool
    const migrated = f.migrated === 1;
    if (wobble === null && poolSol === null) return null;

    const evidence = [];
    let factor = 1;
    let noTrade = null;

    if (poolSol !== null) {
      evidence.push(`${poolSol.toFixed(1)} SOL in the pool${migrated ? '' : ' (plus the curve reserves)'}`);
      // A migrated pool with almost no SOL moves a lot on a small sell.
      if (migrated && poolSol < 5) noTrade = `migrated pool holds only ${poolSol.toFixed(1)} SOL`;
      else if (poolSol < 15) { factor *= 0.5; evidence.push('pool is shallow, so the size is halved'); }
    }
    if (num(a.liquidity) && a.liquidity > 0) evidence.push(`pool value about $${Math.round(a.liquidity).toLocaleString('en-US')}`);

    if (wobble !== null) {
      evidence.push(`price wobble ${wobble.toFixed(2)}% per tick`);
      // Fast pumps are jumpy too, so wobble only shrinks the size. It never stops a buy by itself.
      if (wobble >= 6) { factor *= 0.4; evidence.push('price is extremely jumpy, so the size is cut hard'); }
      else if (wobble >= 3) { factor *= 0.5; evidence.push('price is very jumpy, so the size is cut'); }
      else if (wobble >= 1.5) { factor *= 0.75; evidence.push('price is jumpy, so the size is trimmed'); }
    }

    if (noTrade) {
      return { score: 1, verdict: 'NO_TRADE', confidence: 0.55, evidence: [`no trade: ${noTrade}`, ...evidence].slice(0, 8), details: { sizeSol: 0 } };
    }
    const sizeSol = Math.round(Math.min(BASE_SOL * factor, MAX_SOL) * 1000) / 1000;
    const verdict = factor < 1 ? 'REDUCE' : 'SIZE_OK';
    evidence.unshift(`suggested size ${sizeSol} SOL${factor < 1 ? ' (reduced)' : ''}`);
    const score = verdict === 'SIZE_OK' ? 7 : 5;
    const confidence = wobble !== null && poolSol !== null ? 0.55 : 0.4;
    return { score, verdict, confidence, evidence: evidence.slice(0, 8), details: { sizeSol } };
  }
};
