// A small notebook for one mini bot. The same rules run in the locked process and again on the app's side, which does the saving.
export const MEMORY = { maxKeys: 2000, maxBytes: 256 * 1024, maxKey: 100, maxValue: 4096, defaultDays: 7, maxDays: 30 };
const DAY = 86_400_000;

/** entries: [[key, value, expires, savedAt]]. onChange(key, value or undefined, expires) hears every change, evictions included. */
export function createMemory(entries = [], onChange = () => {}, now = Date.now) {
  const all = new Map(); let bytes = 0;
  const drop = (k, tell = true) => { const e = all.get(k); if (!e) return; bytes -= e.size; all.delete(k); if (tell) onChange(k, undefined, 0); };
  function put(k, value, expires, tell) {
    const text = JSON.stringify(value);
    if (typeof k !== 'string' || !k || k.length > MEMORY.maxKey) throw new Error(`a memory key needs 1 to ${MEMORY.maxKey} characters`);
    if (text === undefined || text.length > MEMORY.maxValue) throw new Error(`a memory value must be plain data under ${MEMORY.maxValue} characters`);
    drop(k, false); // written again, so it becomes the newest
    const size = k.length + text.length; all.set(k, { text, expires, size }); bytes += size;
    if (tell) onChange(k, JSON.parse(text), expires);
    while (all.size > MEMORY.maxKeys || bytes > MEMORY.maxBytes) drop(all.keys().next().value); // the oldest goes first
  }
  for (const [k, v, expires] of entries) if (expires > now()) { try { put(k, v, expires, false); } catch { /* a broken entry is forgotten */ } }
  const live = (k) => { const e = all.get(k); if (e && e.expires <= now()) { drop(k); return null; } return e || null; };
  return {
    get: (k) => { const e = live(k); return e ? JSON.parse(e.text) : null; },
    set: (k, value, { ttlMs = MEMORY.defaultDays * DAY } = {}) => { if (!(ttlMs > 0)) throw new Error('ttlMs must be above 0'); put(k, value, now() + Math.min(ttlMs, MEMORY.maxDays * DAY), true); },
    delete: (k) => drop(k),
    list: (prefix = '') => [...all.keys()].filter((k) => k.startsWith(prefix) && live(k)).map((k) => ({ key: k, value: JSON.parse(all.get(k).text) })),
    dump: () => [...all].map(([k, e]) => [k, JSON.parse(e.text), e.expires]),
    size: () => ({ keys: all.size, bytes })
  };
}
