// SCAN (seat: find). Is this coin worth anyone's time? Judges age, size, activity and stage.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const known = (v) => num(v) && v >= 0; // -1 means unknown for audit fields
const usd = (v) => `$${Math.round(v).toLocaleString('en-US')}`;

export default {
  id: 'SCAN',
  name: 'Scan',
  job: 'find',
  color: '#9be7a8',
  does: 'Decides whether a coin is worth a closer look, from its age, size, activity and stage.',
  author: 'Grok Bot',

  review({ coin, features, audit }) {
    if (!coin || typeof coin !== 'object') return null;
    const f = features || {};
    const a = audit && typeof audit === 'object' ? audit : {};
    const mcap = num(f.mcap) && f.mcap > 0 ? f.mcap : null;
    const age = num(coin.ageMinutes) && coin.ageMinutes >= 0 ? coin.ageMinutes : num(f.age) && f.age >= 0 ? f.age : null;
    if (mcap === null || age === null) return null; // size and age are the basics

    const stage = ['new', 'stretch', 'migrated'].includes(coin.stage) ? coin.stage : null;
    const progress = num(coin.progress) ? coin.progress : null;
    const active = num(f.active30) && f.active30 >= 0 ? f.active30 : null;
    const vol = known(a.volume5m) ? a.volume5m : null;
    const holders = known(a.holders) ? a.holders : known(f.holders) ? f.holders : null;

    const evidence = [];
    let score = 5;

    evidence.push(`market cap ${usd(mcap)}, age ${age < 60 ? `${age.toFixed(1)} min` : `${(age / 60).toFixed(1)} h`}`);
    if (stage) evidence.push(`stage: ${stage}${stage === 'stretch' && progress !== null ? ` (${progress.toFixed(0)}% of the bonding curve)` : ''}`);

    // Size: tiny coins are mostly noise, very large ones rarely move like fresh memes.
    if (mcap < 6000) { score -= 3; evidence.push('market cap is very small'); }
    else if (mcap < 15000) score -= 1;
    else if (mcap <= 500000) score += 1;
    else if (mcap > 5000000) { score -= 1.5; evidence.push('market cap is already very large'); }

    // Age: seconds-old coins have no history; very old ones are usually stale.
    if (age < 1) { score -= 1.5; evidence.push('less than a minute old'); }
    else if (age > 24 * 60) { score -= 1.5; evidence.push('more than a day old'); }

    // Stage: final stretch and fresh migrations get attention; a stalled new coin less so.
    if (stage === 'stretch') score += 1;
    else if (stage === 'migrated') score += age <= 120 ? 1 : 0;
    else if (stage === 'new' && progress !== null && progress < 20) score -= 0.5;

    // Activity.
    if (active !== null) {
      evidence.push(`${active} busy seconds in the last 30 s`);
      if (active >= 10) score += 1;
      else if (active < 4) { score -= 1.5; evidence.push('little trading in the last 30 s'); }
    }
    if (vol !== null) {
      evidence.push(`5 min volume ${usd(vol)}`);
      if (vol >= 5000) score += 0.5;
      else if (vol < 500) { score -= 1; evidence.push('5 min volume is tiny'); }
    }
    if (holders !== null) {
      evidence.push(`${holders} holders`);
      if (holders >= 50) score += 0.5;
      else if (holders < 10) score -= 1;
    }

    score = Math.max(0, Math.min(10, score));
    const verdict = score >= 6.5 ? 'CANDIDATE' : score >= 4 ? 'WATCH' : 'IGNORE';
    const knownCount = [active, vol, holders, stage].filter((v) => v !== null).length;
    const confidence = Math.round((0.35 + knownCount * 0.1) * 100) / 100;
    return { score: Math.round(score * 10) / 10, verdict, confidence, evidence: evidence.slice(0, 8) };
  }
};
