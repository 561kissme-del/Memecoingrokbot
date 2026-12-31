// NARRATIVE (seat: flow). Is the story one people will repeat, or a copy?
// Judges the name, ticker, theme and links, and spots copies of coins seen earlier in this run.
// It only reads the coin's own text and links. It does not check X or the news.

const THEMES = {
  'AI and agents': ['ai', 'agent', 'agents', 'gpt', 'grok', 'bot', 'robot', 'neural', 'llm', 'claude', 'openai', 'agi', 'mind', 'brain'],
  animals: ['dog', 'doge', 'cat', 'inu', 'frog', 'pepe', 'shib', 'bonk', 'wif', 'monkey', 'bear', 'bull', 'duck', 'penguin', 'fish', 'bird', 'ape', 'hamster', 'capybara', 'goat', 'pig', 'fox', 'wolf', 'kitty', 'puppy', 'pup'],
  politics: ['trump', 'maga', 'biden', 'harris', 'vance', 'obama', 'putin', 'musk', 'president', 'election', 'vote', 'potus', 'kamala'],
  celebs: ['elon', 'kanye', 'ye', 'drake', 'taylor', 'swift', 'mrbeast', 'beast', 'ronaldo', 'messi', 'hawk', 'tuah', 'tate', 'kardashian', 'celebrity'],
  events: ['live', 'stream', 'broadcast', 'launch', 'moon', 'halloween', 'christmas', 'new year', 'super bowl', 'olympics', 'etf', 'listing', 'news'],
  memes: ['meme', 'chad', 'wojak', 'gigachad', 'based', 'sigma', 'rizz', 'skibidi', 'npc', 'lol', 'lmao', 'kek', 'degen', 'gm', 'wagmi', 'jeet', 'cope']
};

// Words that usually mean a quick copy or a throwaway launch.
const LOW_EFFORT = ['test', 'testing', 'copy', 'clone', 'fake', 'scam', 'rug', 'asdf', 'aaa', 'xxx'];

const seen = new Map(); // mint -> { key, links: [..], at }
const MAX_SEEN = 3000;
const REMEMBER_MS = 6 * 3600_000;

const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
// A loose key so "Doge Coin", "dogecoin" and "DOGE-COIN" count as the same name.
const keyOf = (coin) => `${coin.name || ''} ${coin.sym || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '');
const nameKey = (coin) => String(coin.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

export function themeOf(coin) {
  const w = new Set([...words(coin?.name), ...words(coin?.sym)]);
  const text = ` ${words(coin?.name).join(' ')} `;
  for (const [theme, keys] of Object.entries(THEMES)) {
    if (keys.some((k) => (k.includes(' ') ? text.includes(` ${k} `) : w.has(k)))) return theme;
  }
  return null;
}

function linkList(links) {
  const l = links && typeof links === 'object' ? links : {};
  return ['x', 'web', 'telegram'].map((k) => [k, typeof l[k] === 'string' ? l[k].trim().toLowerCase().replace(/\/+$/, '') : '']).filter(([, v]) => v);
}

function remember(coin, key, links, now) {
  seen.delete(coin.mint);
  seen.set(coin.mint, { key, name: nameKey(coin), links: links.map(([, v]) => v), at: now });
  for (const [m, v] of seen) if (now - v.at > REMEMBER_MS) seen.delete(m);
  while (seen.size > MAX_SEEN) seen.delete(seen.keys().next().value);
}

export default {
  id: 'NARRATIVE',
  name: 'Narrative',
  job: 'flow',
  color: '#a993ff',
  does: 'Judges whether the name, theme and links make a story people will repeat, and spots copies.',
  author: 'Grok Bot',

  review({ coin, now }) {
    if (!coin || typeof coin !== 'object') return null;
    const name = String(coin.name || '').trim(), sym = String(coin.sym || '').trim();
    if ((!name && !sym) || sym === '?') return null; // no name yet, nothing to judge
    const t = typeof now === 'number' ? now : Date.now();

    const evidence = [];
    let score = 5;
    const theme = themeOf(coin);
    if (theme) { score += 1.5; evidence.push(`theme looks like ${theme}`); }
    else evidence.push('no clear theme in the name or ticker');

    const links = linkList(coin.links);
    if (links.length === 0) { score -= 1.5; evidence.push('no X, website or Telegram link'); }
    else { score += Math.min(links.length, 3) * 0.7; evidence.push(`has ${links.map(([k]) => k).join(', ')} link${links.length > 1 ? 's' : ''}`); }

    const all = words(`${name} ${sym}`);
    if (all.some((w) => LOW_EFFORT.includes(w))) { score -= 3; evidence.push('name or ticker looks like a test or a throwaway'); }
    if (name.length > 32) { score -= 0.5; evidence.push('name is very long'); }
    if (/^(.)\1+$/.test(nameKey(coin)) || /^\d+$/.test(nameKey(coin))) { score -= 1.5; evidence.push('name is repeated letters or only numbers'); }

    // Copies: another coin seen earlier with the same name, or reusing the same links.
    const key = keyOf(coin), nk = nameKey(coin);
    let copy = null, sharedLink = null;
    for (const [mint, v] of seen) {
      if (mint === coin.mint) continue;
      if (!copy && nk && v.name === nk) copy = mint;
      if (!sharedLink && links.some(([, u]) => v.links.includes(u))) sharedLink = mint;
    }
    if (copy) { score -= 3; evidence.push('same name as another coin seen earlier, likely a copy'); }
    if (sharedLink) { score -= 2; evidence.push('reuses a link from another coin seen earlier'); }
    remember(coin, key, links, t);

    score = Math.max(0, Math.min(10, score));
    let verdict = score >= 7 ? 'HOT' : score >= 4 ? 'MODERATE' : 'WEAK';
    if (copy && verdict === 'HOT') verdict = 'MODERATE';

    // Names and links are a thin signal, so confidence stays modest.
    const confidence = links.length ? 0.5 : 0.4;
    return { score: Math.round(score * 10) / 10, verdict, confidence, evidence: evidence.slice(0, 8), details: { theme } };
  }
};
