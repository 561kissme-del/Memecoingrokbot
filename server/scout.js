// Reads what Grokbot found on X and in the news: knowledge/x-scout.json in the public repo, new about every 30 minutes.
// The file is outside text: everything is checked again here, and old or odd entries are dropped.
import { topicsFrom, weigh } from './buzz.js';

const URL_ = 'https://raw.githubusercontent.com/561kissme-del/Memecoingrokbot/main/knowledge/x-scout.json';
const MIN = 60_000;
export const SCOUT = { everyMs: 5 * MIN, topicsMs: 120 * MIN, coinsMs: 45 * MIN, maxBytes: 200_000 };
const https = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

/** Turns the file into topics and coin reports. Throws when the file as a whole makes no sense. */
export function readScout(file, now) {
  const at = Date.parse(file?.at);
  if (!Number.isFinite(at) || at > now + 5 * MIN) throw new Error('the file has no usable time');
  if (!Array.isArray(file.topics) || !Array.isArray(file.coins)) throw new Error('topics or coins are missing');
  const topics = topicsFrom(file.topics, https), coins = new Map();
  for (const c of file.coins.slice(0, 20)) {
    if (!c || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.address || '')) continue;
    const links = [c.catalyst?.url, c.tech?.url, c.warning?.url].filter(https), r = weigh(c, links);
    if (r.score > 5) { r.score = 5; r.verdict = 'SOME'; } // a handful of posts is too thin to praise a coin, so it can only warn
    r.details.hold = false; r.evidence.push('from Grokbot\'s X scout');
    coins.set(c.address, { ...r, evidence: r.evidence.slice(-8), at });
  }
  return { at, topics, coins };
}

export function createScout({ get = fetch, now = Date.now } = {}) {
  let last = null, error = null, askedAt = -Infinity;
  const young = (ms) => last && now() - last.at < ms;
  return {
    async tick() {
      if (now() - askedAt < SCOUT.everyMs) return false;
      askedAt = now();
      try {
        const res = await get(URL_, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        if (res.status === 404) throw new Error('Grokbot has not sent its first results yet');
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        const text = await res.text(); if (text.length > SCOUT.maxBytes) throw new Error('the file is too big');
        const next = readScout(JSON.parse(text), now()), isNew = next.at !== last?.at;
        last = next; error = null; return isNew;
      } catch (e) { error = String(e.message).slice(0, 120); return false; }
    },
    topics: () => (young(SCOUT.topicsMs) ? last.topics : []),
    fresh: (mint) => (young(SCOUT.coinsMs) ? last.coins.get(mint) || null : null),
    status: () => ({ at: last?.at || null, old: Boolean(last) && !young(SCOUT.topicsMs), error, coins: young(SCOUT.coinsMs) ? last.coins.size : 0 })
  };
}
export const noScout = { tick: async () => false, topics: () => [], fresh: () => null, status: () => null };
