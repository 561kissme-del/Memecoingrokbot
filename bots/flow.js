// FLOW (seat: flow). Is the buying real, or is one big trade faking it?
// Uses buyShare30, buyShare120, speedUp, bigTrade and active30. Plain rules only, no model calls.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pct = (v) => `${Math.round(v * 100)}%`;

export default {
  id: 'FLOW',
  name: 'Flow',
  job: 'flow',
  color: '#6fd3e6',
  does: 'Checks whether the buying is real, or one big trade is faking it.',
  author: 'Grok Bot',

  review({ features }) {
    const f = features || {};
    // Shares are 0 to 1. Anything else (missing, or a sentinel) means we cannot judge.
    const share = (v) => num(v) && v >= 0 && v <= 1;
    if (!share(f.buyShare30) || !num(f.active30) || f.active30 < 0) return null;
    if (f.active30 < 3) return null; // too few busy seconds to tell buying from noise

    const s30 = f.buyShare30;
    const s120 = share(f.buyShare120) ? f.buyShare120 : null;
    const speed = num(f.speedUp) && f.speedUp >= 0 ? f.speedUp : null;
    const big = share(f.bigTrade) ? f.bigTrade : null;

    // Start from the last 30 s of buying, then blend in the 2 min picture so one burst counts less.
    let score = s30 * 10;
    if (s120 !== null) score = score * 0.65 + s120 * 10 * 0.35;

    const evidence = [`${pct(s30)} of the last 30 s was buying, over ${f.active30} busy seconds`];
    if (s120 !== null) evidence.push(`${pct(s120)} of the last 2 min was buying`);

    // Volume speeding up supports the move; volume drying up weakens it.
    if (speed !== null) {
      if (speed >= 1.5) { score += 1; evidence.push(`volume is speeding up (${speed.toFixed(1)}x the 2 min pace)`); }
      else if (speed < 0.6) { score -= 1; evidence.push(`volume is slowing down (${speed.toFixed(1)}x the 2 min pace)`); }
      else evidence.push(`volume pace is ${speed.toFixed(1)}x the 2 min average`);
    }

    // One trade that is most of the 30 s volume can make buying look stronger than it is.
    let faked = false;
    if (big !== null) {
      if (big > 0.6) { score -= 3; faked = true; evidence.push(`one trade was ${pct(big)} of the 30 s volume, so the buying may be one wallet`); }
      else if (big > 0.4) { score -= 1.5; evidence.push(`one trade was ${pct(big)} of the 30 s volume`); }
      else evidence.push(`biggest trade was ${pct(big)} of the 30 s volume`);
    }

    // Buying that faded between the 2 min and the 30 s window is a warning.
    if (s120 !== null && s120 - s30 > 0.2) { score -= 1; evidence.push('buying faded compared with the last 2 min'); }

    score = clamp(score, 0, 10);
    let verdict = score >= 7 ? 'STRONG' : score >= 4 ? 'NEUTRAL' : 'WEAK';
    if (faked && verdict === 'STRONG') verdict = 'NEUTRAL'; // never call faked buying strong

    // More busy seconds and a known 2 min share make the read more trustworthy.
    let confidence = 0.35 + Math.min(f.active30, 15) / 15 * 0.35 + (s120 !== null ? 0.1 : 0) + (big !== null ? 0.05 : 0);
    confidence = clamp(confidence, 0, 0.85);

    return { score: Math.round(score * 10) / 10, verdict, confidence: Math.round(confidence * 100) / 100, evidence };
  }
};
