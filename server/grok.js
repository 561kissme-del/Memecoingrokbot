// The only door to paid Grok calls. Money is set aside before every call, so the daily cap holds. The key stays in this file.
const URL_ = 'https://api.x.ai/v1/responses';
const TICKS = 1e10; // xAI counts cost in ten-billionths of a dollar
const FLOOR = 0.2;  // set aside per call until we know better; X search is billed per post, so the exact cost is only known afterwards
const day = (t) => new Date(t).toISOString().slice(0, 10);

export function createGrok({ key = '', store, maxUsd, maxCalls, model = 'grok-4.7', send = fetch, now = Date.now, timeoutMs = 90_000 }) {
  let busy = false, stopped = null, restUntil = 0, simple = false, error = null;
  const book = () => { const b = store.get('grok') || {}; return b.day === day(now()) ? b : { day: day(now()), usd: 0, calls: 0, top: b.top || 0, sum: b.sum || 0, n: b.n || 0 }; };
  const reserve = (b) => Math.max(FLOOR, b.top || 0);
  const hide = (s) => String(s).replaceAll(key || '\0', '[key]').slice(0, 160);
  function why() {
    if (!key) return 'nokey';
    if (stopped) return 'stopped';
    const b = book();
    if (b.calls >= maxCalls || b.usd + reserve(b) > maxUsd) return 'spent';
    return busy || now() < restUntil ? 'busy' : null;
  }
  /** Asks one question. Returns { data, links } or null. Never throws. */
  async function ask({ system, question, schema, name, tools, turns = 2 }) {
    if (why()) return null;
    busy = true;
    const b = book(), held = reserve(b); b.usd += held; b.calls++; store.set('grok', b); // a crash halfway still counts as spent
    const settle = (usd) => { const v = book(); if (v.day === b.day) { v.usd = Math.max(0, v.usd - held + usd); } if (usd > 0) { v.top = Math.max(v.top || 0, usd); v.sum += usd; v.n++; } store.set('grok', v); };
    try {
      const body = { model, input: [{ role: 'system', content: system }, { role: 'user', content: question }], tools, max_turns: turns, max_output_tokens: 2000, text: { format: { type: 'json_schema', name, schema, strict: true } } };
      if (!simple) body.reasoning = { effort: 'low' };
      const res = await send(URL_, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        const text = hide(await res.text().catch(() => ''));
        if (res.status < 500) settle(0); // turned away, so nothing was billed
        if (res.status === 401 || res.status === 403) stopped = 'Grok did not accept the key';
        else if (res.status === 402) stopped = 'the Grok account has no credit';
        else if (res.status === 400 && !simple) simple = true; else restUntil = now() + 10 * 60_000;
        throw new Error(`Grok answered ${res.status}: ${text}`);
      }
      const out = await res.json(), u = out.usage || {};
      const cost = u.cost_in_usd_ticks > 0 ? u.cost_in_usd_ticks / TICKS : u.cost_in_nano_usd > 0 ? u.cost_in_nano_usd / 1e9 : held;
      settle(cost);
      const parts = (out.output || []).flatMap((o) => (o.type === 'message' ? o.content || [] : [])).filter((c) => c.type === 'output_text');
      const links = [...(out.citations || []), ...parts.flatMap((p) => (p.annotations || []).map((a) => a.url))].filter((l) => typeof l === 'string');
      const data = JSON.parse(parts.map((p) => p.text).join(''));
      error = null;
      return { data, links, cost };
    } catch (e) { error = hide(e.message); if (!stopped && restUntil < now()) restUntil = now() + 60_000; return null; } finally { busy = false; }
  }
  return {
    ask, why, get on() { return Boolean(key); },
    /** How long to wait between coin checks so the money lasts about 12 hours. */
    gapMs() { const b = book(), each = b.n ? b.sum / b.n : FLOOR, left = Math.max(1, (maxUsd - b.usd) / each); return Math.max(2 * 60_000, Math.min(60 * 60_000, (12 * 3600_000) / left)); },
    status() { const b = book(); return { on: Boolean(key), state: why() || 'ready', usd: Math.round(b.usd * 1000) / 1000, maxUsd, calls: b.calls, each: b.n ? Math.round((b.sum / b.n) * 1000) / 1000 : null, error: stopped || error }; }
  };
}
