// TREND (seat: flow). Is this coin's theme moving across the market right now?
// Keeps its own memory of which themes rose in the last hour. Memory is bounded:
// one entry per coin, saved across restarts, dropped after an hour, and never more than MAX_COINS entries.

const THEMES = {
  'AI and agents': ['ai', 'agent', 'agents', 'gpt', 'grok', 'bot', 'robot', 'neural', 'llm', 'claude', 'openai', 'agi', 'mind', 'brain'],
  animals: ['dog', 'doge', 'cat', 'inu', 'frog', 'pepe', 'shib', 'bonk', 'wif', 'monkey', 'bear', 'bull', 'duck', 'penguin', 'fish', 'bird', 'ape', 'hamster', 'capybara', 'goat', 'pig', 'fox', 'wolf', 'kitty', 'puppy', 'pup'],
  politics: ['trump', 'maga', 'biden', 'harris', 'vance', 'obama', 'putin', 'musk', 'president', 'election', 'vote', 'potus', 'kamala'],
  celebs: ['elon', 'kanye', 'ye', 'drake', 'taylor', 'swift', 'mrbeast', 'beast', 'ronaldo', 'messi', 'hawk', 'tuah', 'tate', 'kardashian', 'celebrity'],
  events: ['live', 'stream', 'broadcast', 'launch', 'moon', 'halloween', 'christmas', 'new year', 'super bowl', 'olympics', 'etf', 'listing', 'news'],
  memes: ['meme', 'chad', 'wojak', 'gigachad', 'based', 'sigma', 'rizz', 'skibidi', 'npc', 'lol', 'lmao', 'kek', 'degen', 'gm', 'wagmi', 'jeet', 'cope']
};

const HOUR = 3600_000;
const MAX_COINS = 1200;
const RISE = 10; // ret180 (%) that counts as "rose" over the last 3 min
const local = new Map(); // only for direct calls without the app's notebook
const localBook = {
  list: (prefix) => [...local].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })),
  set: (k, v) => { local.delete(k); local.set(k, v); },
  delete: (k) => local.delete(k)
};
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

const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
function themeOf(coin) {
  const w = new Set([...words(coin?.name), ...words(coin?.sym)]);
  const text = ` ${words(coin?.name).join(' ')} `;
  for (const [theme, keys] of Object.entries(THEMES)) {
    if (keys.some((k) => (k.includes(' ') ? text.includes(` ${k} `) : w.has(k)))) return theme;
  }
  return null;
}

export default {
  id: 'TREND',
  name: 'Trend',
  job: 'flow',
  color: '#f3cf5b',
  does: 'Remembers which themes rose in the last hour and says whether this coin rides one.',
  author: 'Grok Bot',

  review({ coin, features, now, memory }) {
    if (!coin || !coin.mint) return null;
    const t = typeof now === 'number' ? now : Date.now();
    const theme = themeOf(coin);
    const ret = features?.ret180;
    const retKnown = typeof ret === 'number' && Number.isFinite(ret) && ret !== -999;

    const book = memory || localBook;
    const own = coinKey(coin.mint);
    const saved = book.list('');
    const entries = [];
    for (const e of saved) {
      const v = e.value;
      if (!v || typeof v.at !== 'number' || !Number.isFinite(v.ret)) { book.delete(e.key); continue; }
      if (t - v.at > HOUR) { book.delete(e.key); continue; }
      if (e.key !== own) entries.push(e);
    }

    // Record this coin once per look; the latest look replaces the older one.
    if (theme && retKnown) {
      for (const e of entries.splice(0, Math.max(0, entries.length - (MAX_COINS - 1)))) book.delete(e.key);
      book.set(own, { theme, ret, at: t }, { ttlMs: HOUR });
    }
    if (!theme) {
      return { score: 4, verdict: 'QUIET', confidence: 0.3, evidence: ['no known theme in the name, so no theme trend to compare'] };
    }

    // Count other coins of the same theme seen in the last hour, and how many of them rose.
    let peers = 0, rose = 0, sum = 0;
    for (const { value: v } of entries) {
      if (v.theme !== theme) continue;
      peers++; sum += v.ret; if (v.ret >= RISE) rose++;
    }
    if (peers < 3) {
      return { score: 4.5, verdict: 'QUIET', confidence: 0.25, evidence: [`theme: ${theme}`, `only ${peers} other ${theme} coin${peers === 1 ? '' : 's'} seen in the last hour, too few to call a trend`] };
    }

    const share = rose / peers;
    const avg = sum / peers;
    let score = 3 + share * 7 + (avg > 5 ? 1 : avg < -5 ? -1 : 0);
    if (retKnown && ret >= RISE) score += 0.5; // this coin is rising with its theme
    score = Math.max(0, Math.min(10, score));

    let verdict = 'QUIET';
    if (share >= 0.4 && rose >= 3) verdict = 'TRENDING';
    else if (share >= 0.2 && rose >= 2) verdict = 'EMERGING';

    const evidence = [
      `theme: ${theme}`,
      `${rose} of ${peers} other ${theme} coins rose ${RISE}% or more over 3 min in the last hour`,
      `average 3 min move of those coins: ${avg >= 0 ? '+' : ''}${avg.toFixed(1)}%`
    ];
    if (retKnown) evidence.push(`this coin moved ${ret >= 0 ? '+' : ''}${ret.toFixed(1)}% in 3 min`);
    const confidence = Math.min(0.75, 0.3 + peers / 40);
    return { score: Math.round(score * 10) / 10, verdict, confidence: Math.round(confidence * 100) / 100, evidence, details: { theme, peers, rose } };
  }
};
