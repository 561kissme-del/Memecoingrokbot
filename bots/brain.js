// BRAIN (seat: learn, last: true). Reads every other bot's report and gives the final opinion.
// BUY or SKIP. SKIP is a veto, so it stops a buy. BUY never buys by itself:
// the strategy, the safety checks and the risk gate still decide.
// A BLOCK, NO_TRADE, SKIP or AVOID_ENTRY from any other bot means SKIP.

const VETO = ['BLOCK', 'SKIP', 'NO_TRADE', 'AVOID_ENTRY'];
// Same weights as strategy.v1.json agentWeights. Used only to combine opinions.
const WEIGHTS = { SCAN: 0.1, RUG: 0.2, FLOW: 0.2, NARRATIVE: 0.15, TREND: 0.15, SIZE: 0.05, EXIT: 0.15 };
const WEAK = { FLOW: 'WEAK', NARRATIVE: 'WEAK', RUG: 'CAUTION', MEMORY: 'CAUTION', SCAN: 'IGNORE' };

export default {
  id: 'BRAIN',
  name: 'Brain',
  job: 'learn',
  color: '#f4f3ef',
  does: 'Combines the other bots\' reports into a final BUY or SKIP. Any veto from them means SKIP.',
  author: 'Grok Bot',
  last: true,

  review({ reports }) {
    const all = reports && typeof reports === 'object' ? reports : {};
    const others = Object.entries(all).filter(([id, r]) => id !== 'BRAIN' && r && typeof r.score === 'number' && !(id === 'MEMORY' && r.verdict === 'UNKNOWN')); // an unknown history is not an opinion
    if (others.length < 2) return null; // too few opinions to combine

    const vetoes = others.filter(([, r]) => VETO.includes(r.verdict));
    let wSum = 0, sSum = 0, cSum = 0;
    for (const [id, r] of others) {
      const w = (WEIGHTS[id] ?? 0.1) * (typeof r.confidence === 'number' ? Math.max(0.1, r.confidence) : 0.5);
      wSum += w; sSum += w * r.score; cSum += typeof r.confidence === 'number' ? r.confidence : 0.5;
    }
    const combined = wSum ? sSum / wSum : 5;
    const weakOnes = others.filter(([id, r]) => WEAK[id] === r.verdict).map(([id]) => id);
    const said = others.map(([id, r]) => `${id} ${r.verdict} ${r.score.toFixed(1)}`).join(', ');

    const evidence = [];
    let verdict;
    if (vetoes.length) {
      verdict = 'SKIP';
      for (const [id, r] of vetoes) evidence.push(`${id} said ${r.verdict}${r.evidence?.[0] ? `: ${r.evidence[0]}` : ''}`);
    } else if (combined >= 6 && weakOnes.length < 2) {
      verdict = 'BUY';
      evidence.push(`combined score ${combined.toFixed(1)} from ${others.length} bots, no veto`);
    } else {
      // A weak combined score is not a veto: SKIP would also stop the practice trades that feed the learner.
      // So the brain stays quiet here and lets the strategy and the fixed checks decide.
      return null;
    }
    evidence.push(said);

    const score = verdict === 'SKIP' && vetoes.length ? Math.min(combined, 2) : combined;
    const confidence = Math.min(0.85, (cSum / others.length) * Math.min(1, others.length / 5));
    return {
      score: Math.round(Math.max(0, Math.min(10, score)) * 10) / 10,
      verdict,
      confidence: Math.round(confidence * 100) / 100,
      evidence: evidence.slice(0, 8),
      details: { combined: Math.round(combined * 10) / 10, reports: others.length, vetoes: vetoes.map(([id]) => id) }
    };
  }
};
