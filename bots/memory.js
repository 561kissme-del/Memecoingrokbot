// MEMORY (seat: safety). Uses what the app remembers about a coin's creator, name and links.
// A crash here is a measured sudden price drop, not proof that anyone intended a rug.
// It also learns how other coins of the same theme moved. A theme can only cause CAUTION.
import { themeOf } from './narrative.js';

const DAY = 86_400_000;
const KEEP = 7 * DAY;
const AFTER = 4 * 60_000;
const UNTIL = 60 * 60_000;
const MAX_COINS = 1000;

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const plural = (n) => `${n} coin${n === 1 ? '' : 's'}`;
function record(h) {
  if (!h || typeof h !== 'object') return null;
  const seen = count(h.seen), rugs = Math.min(seen, count(h.rugs));
  return seen > 0 ? { seen, rugs, migrated: count(h.migrated) } : null;
}
const mostlyCrashed = (h) => Boolean(h && h.rugs >= 2 && h.rugs / h.seen >= 0.5);

function coinKey(mint) {
  const str = String(mint);
  if (`c:${str}`.length <= 100) return `c:${str}`;
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    a = Math.imul(a ^ str.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ str.charCodeAt(i), 0x85ebca6b);
    b ^= b >>> 13;
  }
  return `h:${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

// One outcome per coin: the change at the first look 4 to 60 minutes after this bot first saw it.
function themeRecord({ coin, prices, now, memory }) {
  const theme = themeOf(coin);
  if (!theme || !memory || !coin.mint) return null;
  const t = typeof now === 'number' ? now : Date.now();
  const own = coinKey(coin.mint);
  const entries = memory.list('');
  let observed = 0, fell = 0;
  const live = [];
  for (const e of entries) {
    const v = e.value;
    if (!v || typeof v.at !== 'number' || t - v.at > KEEP) { memory.delete(e.key); continue; }
    if (e.key !== own) {
      live.push(e);
      if (v.theme === theme && typeof v.change === 'number' && Number.isFinite(v.change)) {
        observed++;
        if (v.change <= -20) fell++;
      }
    }
  }

  const last = Array.isArray(prices) ? prices.at(-1) : null;
  const price = last && typeof last.price === 'number' && Number.isFinite(last.price) && last.price > 0 ? last.price : null;
  if (price) {
    const mine = memory.get(own);
    const migrated = coin.stage === 'migrated';
    if (!mine || typeof mine.at !== 'number' || t - mine.at > KEEP) {
      for (const e of live.slice(0, Math.max(0, live.length - (MAX_COINS - 1)))) memory.delete(e.key);
      memory.set(own, { theme, price: Number(price.toPrecision(8)), at: t, migrated, change: null }, { ttlMs: KEEP });
    } else if (mine.change === null && !mine.skip) {
      const age = t - mine.at;
      // Migration can change the price scale, and a very late look is not the same measurement.
      if (mine.migrated !== migrated || age > UNTIL) {
        memory.set(own, { ...mine, skip: true }, { ttlMs: Math.max(1, KEEP - Math.max(0, age)) });
      } else if (age >= AFTER) {
        memory.set(own, { ...mine, change: Math.round((price / mine.price - 1) * 1000) / 10 }, { ttlMs: Math.max(1, KEEP - age) });
      }
    }
  }
  return { theme, observed, fell, bad: observed >= 10 && fell / observed >= 0.7 };
}

export default {
  id: 'MEMORY',
  name: 'Memory',
  job: 'safety',
  color: '#8fdcec',
  does: 'Remembers creators and coins that crashed, and warns about copies and themes that keep falling.',
  author: 'Grok Bot',

  review(input) {
    const { coin, history } = input;
    if (!coin || typeof coin !== 'object') return null;
    const h = history && typeof history === 'object' ? history : {};
    const creator = record(h.creator), name = record(h.sameName), link = record(h.sameLink);
    const theme = themeRecord(input);
    const blocks = [], cautions = [], notes = [];

    if (creator?.rugs) {
      const text = `creator had sudden crashes in ${creator.rugs} of ${plural(creator.seen)} remembered`;
      (mostlyCrashed(creator) ? blocks : cautions).push(text);
    }
    // A shared name or a generic shared link alone is common, so copies block only together.
    const bothCopies = mostlyCrashed(name) && mostlyCrashed(link);
    if (name?.rugs) (bothCopies ? blocks : cautions).push(`same name as ${plural(name.rugs)} that crashed suddenly (${name.seen} earlier with this name)`);
    if (link?.rugs) (bothCopies ? blocks : cautions).push(`same link as ${plural(link.rugs)} that crashed suddenly (${link.seen} earlier with these links)`);
    if (theme?.bad) cautions.push(`${theme.fell} of ${theme.observed} other ${theme.theme} coins fell 20% or more after first being seen`);

    const known = [creator, name, link].filter(Boolean).length;
    if (creator && !creator.rugs) notes.push(`no sudden crash recorded for this creator in ${plural(creator.seen)}`);
    if (!known) notes.push('no earlier history for this creator, name or links, so its history is unknown');
    notes.push('this covers only coins and crashes the app watched');

    let verdict = 'PASS', score = 7;
    if (blocks.length) { verdict = 'BLOCK'; score = 1; }
    else if (cautions.length) { verdict = 'CAUTION'; score = cautions.length === 1 ? 3.5 : 3; }
    else if (!known) { verdict = 'UNKNOWN'; score = 5; }

    const evidence = [...blocks.map((x) => `danger: ${x}`), ...cautions.map((x) => `caution: ${x}`), ...notes];
    const seen = Math.max(creator?.seen || 0, name?.seen || 0, link?.seen || 0);
    const confidence = verdict === 'UNKNOWN' ? 0.1 : Math.min(0.75, 0.35 + seen * 0.05);
    return {
      score, verdict, confidence: Math.round(confidence * 100) / 100,
      evidence: evidence.slice(0, 8),
      details: theme ? { theme: theme.theme, observed: theme.observed, fell: theme.fell } : {}
    };
  }
};
