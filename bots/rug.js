// RUG (seat: safety). A second look for danger the fixed safety checks miss,
// such as odd holder or creator patterns. It never replaces server/guard.js:
// it can only add a BLOCK or a CAUTION on top. BLOCK is kept for clear danger.

const num = (v) => typeof v === 'number' && Number.isFinite(v);
// Audit fields are null when unknown. Feature copies use -1 for unknown.
const known = (v) => num(v) && v >= 0;
const pct = (v) => `${v.toFixed(v < 10 ? 1 : 0)}%`;

export default {
  id: 'RUG',
  name: 'Rug',
  job: 'safety',
  color: '#ff8f8f',
  does: 'Looks again for holder and creator patterns the fixed checks miss. Blocks only on clear danger.',
  author: 'Grok Bot',

  review({ features, audit }) {
    const a = audit && typeof audit === 'object' ? audit : null;
    const f = features || {};
    if (!a) return null;

    const top = known(a.topPct) ? a.topPct : known(f.topPct) ? f.topPct : null;
    const dev = known(a.devPct) ? a.devPct : known(f.devPct) ? f.devPct : null;
    const bundle = known(a.bundlePct) ? a.bundlePct : null;
    const bots = known(a.botPct) ? a.botPct : known(f.botPct) ? f.botPct : null;
    const holders = known(a.holders) ? a.holders : known(f.holders) ? f.holders : null;
    const devMints = known(a.devMints) ? a.devMints : known(f.devMints) ? f.devMints : null;
    const devMigrations = known(a.devMigrations) ? a.devMigrations : null;
    const fromHigh = num(f.fromHigh) && f.fromHigh >= 0 ? f.fromHigh : null;

    // Without the main holder facts there is not enough to give a second opinion.
    if (top === null && dev === null && bots === null && bundle === null) return null;

    const blocks = [], cautions = [], notes = [];
    let score = 9;

    // Clear danger: patterns that look like a coordinated dump setup.
    if (bundle !== null && bundle >= 25) blocks.push(`bundles hold ${pct(bundle)}`);
    if (top !== null && top >= 40) blocks.push(`top holders own ${pct(top)}`);
    if (devMints !== null && devMigrations !== null && devMints >= 20 && devMigrations / devMints < 0.05) {
      blocks.push(`creator made ${devMints} coin${devMints === 1 ? '' : 's'} and only ${devMigrations} migrated`);
    }
    if (fromHigh !== null && fromHigh >= 60 && bundle !== null && bundle >= 15) {
      blocks.push(`price is ${pct(fromHigh)} below its high while bundles hold ${pct(bundle)}`);
    }

    // Softer warnings: worth care, not a block.
    // botPct is often high on busy migrated coins that pass every fixed check, so it is a caution, never a block by itself.
    if (bots !== null && bots >= 50) { cautions.push(`bots hold ${pct(bots)}`); score -= 2; }
    else if (bots !== null && bots >= 25) { cautions.push(`bots hold ${pct(bots)}`); score -= 1; }
    if (bundle !== null && bundle >= 12 && bundle < 25) { cautions.push(`bundles hold ${pct(bundle)}`); score -= 1.5; }
    if (top !== null && top >= 30 && top < 40) { cautions.push(`top holders own ${pct(top)}`); score -= 1.5; }
    if (dev !== null && dev >= 5) { cautions.push(`creator holds ${pct(dev)}`); score -= 1; }
    if (holders !== null && holders < 25) { cautions.push(`only ${holders} holders`); score -= 1.5; }
    if (devMints !== null && devMints >= 10 && (devMigrations === null || devMigrations / devMints < 0.1) && !(devMints >= 20 && devMigrations !== null && devMigrations / devMints < 0.05)) {
      cautions.push(`creator made ${devMints} coin${devMints === 1 ? '' : 's'}${devMigrations !== null ? `, ${devMigrations} migrated` : ''}`); score -= 1.5;
    }
    if (fromHigh !== null && fromHigh >= 50 && !blocks.length) { cautions.push(`price is ${pct(fromHigh)} below its high`); score -= 1; }

    // Plain facts for the record.
    if (top !== null) notes.push(`top holders own ${pct(top)}`);
    if (dev !== null) notes.push(`creator holds ${pct(dev)}`);
    if (bots !== null) notes.push(`bots hold ${pct(bots)}`);
    if (bundle !== null) notes.push(`bundles hold ${pct(bundle)}`);
    if (holders !== null) notes.push(`${holders} holders`);
    if (devMints !== null) notes.push(`creator made ${devMints} coin${devMints === 1 ? '' : 's'}${devMigrations !== null ? `, ${devMigrations} migrated` : ''}`);

    let verdict, evidence;
    if (blocks.length) {
      verdict = 'BLOCK'; score = Math.min(score, 1);
      evidence = [...blocks.map((b) => `danger: ${b}`), ...cautions.map((c) => `also: ${c}`)];
    } else if (cautions.length) {
      verdict = 'CAUTION'; score = Math.max(3, Math.min(score, 6));
      evidence = [...cautions.map((c) => `caution: ${c}`), ...notes];
    } else {
      verdict = 'PASS'; score = Math.max(score, 7);
      evidence = ['no odd holder or creator pattern found', ...notes];
    }

    // Confidence grows with how many of the facts were known.
    const knownCount = [top, dev, bundle, bots, holders, devMints].filter((v) => v !== null).length;
    const confidence = Math.round((0.3 + knownCount * 0.1) * 100) / 100;
    return { score: Math.round(score * 10) / 10, verdict, confidence: Math.min(confidence, 0.9), evidence: evidence.slice(0, 8) };
  }
};
