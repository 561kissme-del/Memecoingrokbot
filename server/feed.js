// Live prices. Two lanes, both free and read-only:
//   wide lane  every watched coin is re-read about once a second, 100 accounts per call
//   fast lane  the hottest coins are pushed the moment a trade lands
import { FEED, HTTP_RPC, JUP, PUMPPORTAL, WS_RPC } from './config.js';
import { WSOL, curveAddress, poolAddress, readAmount, readCurve, readMint, readPool, TOKEN, TOKEN_2022, walletAddress } from './solana.js';

export function createFeed({ onPrice, onCreate, onMigrate, onFinished, onLost }) {
  const coins = new Map(); // mint -> { mint, migrated, curve | poolId, pool, slot, readAt, misses }
  const stats = { polls: 0, bad: 0, pollMs: null, cycleMs: null, streamAt: 0, pumpAt: 0, pollAt: 0, error: null, trades: 0, odd: 0 };
  const timers = [];
  let queue = [], cycleAt = 0, pausedUntil = 0, stopped = false, hot = [];

  const safely = (fn) => (e) => { try { fn(e); } catch (err) { stats.odd++; stats.oddWhy = String(err.message).slice(0, 120); } }; // one odd message must never stop the app

  const accountsOf = (c) => (!c.migrated ? [c.curve] : c.pool ? [c.pool.baseVault, c.pool.quoteVault] : [c.poolId]);

  function add(mint, migrated = false) {
    const old = coins.get(mint);
    if (old && old.migrated === migrated) return;
    if (old) unstream(mint);
    coins.set(mint, migrated ? { mint, migrated, poolId: poolAddress(mint), slot: 0, misses: 0 } : { mint, migrated, curve: curveAddress(mint), slot: 0, misses: 0 });
  }
  function drop(mint) { unstream(mint); coins.delete(mint); }

  function report(c, slot, price, sol, progress = null) {
    c.slot = slot;
    c.readAt = Date.now();
    if (price > 0 && Number.isFinite(price)) onPrice(c.mint, c.readAt, price, sol, c.migrated, progress);
  }

  // ---- wide lane
  async function poll() {
    if (stopped || Date.now() < pausedUntil) return;
    if (!queue.length) {
      if (Date.now() - cycleAt < FEED.minCycleMs) return;
      queue = [...coins.values()];
      if (cycleAt) stats.cycleMs = Date.now() - cycleAt;
      cycleAt = Date.now();
    }
    const batch = [], keys = [];
    while (queue.length) {
      const c = queue[0];
      const need = accountsOf(c);
      if (keys.length + need.length > 100) break;
      queue.shift();
      if (coins.get(c.mint) !== c) continue;
      batch.push({ c, at: keys.length, n: need.length, pooled: Boolean(c.pool) });
      keys.push(...need);
    }
    if (!keys.length) return;
    const t = performance.now();
    try {
      const res = await fetch(HTTP_RPC, { method: 'POST', signal: AbortSignal.timeout(4000), headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [keys, { encoding: 'base64', commitment: 'processed' }] }) });
      if (res.status === 429) { pausedUntil = Date.now() + 1000 * Math.min(30, Number(res.headers.get('retry-after')) || 5); throw new Error('price server asked us to slow down'); }
      const { result, error } = await res.json();
      if (!result) throw new Error(error?.message || 'no result');
      stats.polls++; stats.pollAt = Date.now(); stats.error = null;
      stats.pollMs = Math.round((stats.pollMs ?? 60) * 0.9 + (performance.now() - t) * 0.1);
      const { slot } = result.context;
      for (const { c, at, n, pooled } of batch) {
        if (coins.get(c.mint) !== c) continue;
        settle(c, slot, result.value.slice(at, at + n).map((v) => v && Buffer.from(v.data[0], 'base64')), pooled);
      }
    } catch (e) { stats.bad++; stats.badAt = Date.now(); stats.error = e.message; }
  }

  function settle(c, slot, data, pooled) {
    if (!data[0]) { if (++c.misses > 40) { drop(c.mint); onLost(c.mint, 'no account found'); } return; }
    c.misses = 0;
    if (!c.migrated) return curve(c, slot, data[0]);
    if (!pooled) {
      const pool = readPool(data[0]);
      if (!pool || pool.base !== c.mint || pool.quote !== WSOL) { drop(c.mint); onLost(c.mint, 'not paired with SOL'); return; }
      c.pool = pool;
      return;
    }
    if (!data[1] || slot < c.slot) return;
    const tokens = Number(readAmount(data[0])) / 1e6, sol = Number(readAmount(data[1])) / 1e9 + c.pool.extraSol;
    if (!(tokens > 0)) return;
    c.k = tokens * sol;
    report(c, slot, sol / tokens, sol);
  }

  function curve(c, slot, data) {
    if (slot < c.slot) return;
    if (data.length > 48 && data[48] === 1) { if (!c.done) { c.done = true; onFinished(c.mint); } return; }
    const r = readCurve(data);
    if (!r) { drop(c.mint); onLost(c.mint, 'not paired with SOL'); return; }
    report(c, slot, r.price, r.sol, r.progress);
  }

  // ---- fast lane
  let ws = null, wsOpen = false, nextId = 1, tries = 0, wsSeen = 0;
  const subs = new Map(), asks = new Map(), byId = new Map(); // address -> id | null, request -> ask, id -> mint
  const streamAddress = (c) => (c.migrated ? (c.k ? c.pool.quoteVault : null) : c.curve);
  const say = (method, params) => { const id = nextId++; try { ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params })); } catch { /* closing */ } return id; };

  function connect() {
    if (stopped) return;
    const mine = ws = new WebSocket(WS_RPC);
    subs.clear(); asks.clear(); byId.clear();
    wsSeen = Date.now();
    mine.onopen = () => { if (mine === ws) { wsOpen = true; say('slotSubscribe', []); } };
    mine.onerror = () => {};
    mine.onclose = () => { if (mine !== ws) return; wsOpen = false; setTimeout(connect, Math.min(30_000, 500 * 2 ** Math.min(6, tries++))); };
    mine.onmessage = safely((e) => {
      if (mine !== ws) return;
      wsSeen = stats.streamAt = Date.now();
      const m = JSON.parse(e.data);
      if (m.id != null) {
        const ask = asks.get(m.id);
        asks.delete(m.id);
        if (!ask) return;
        if (m.error) { subs.delete(ask.address); return; }
        if (!subs.has(ask.address)) { say('accountUnsubscribe', [m.result]); return; }
        tries = 0;
        subs.set(ask.address, m.result); byId.set(m.result, ask.mint);
      } else if (m.method === 'accountNotification') {
        const c = coins.get(byId.get(m.params.subscription));
        const { context, value } = m.params.result;
        if (!c || !value) return;
        stats.trades++;
        const data = Buffer.from(value.data[0], 'base64');
        if (!c.migrated) { if (data.length !== 165) curve(c, context.slot, data); return; }
        const amount = readAmount(data);
        if (amount === null || !c.k || context.slot < c.slot) return;
        const sol = Number(amount) / 1e9 + c.pool.extraSol;
        report(c, context.slot, (sol * sol) / c.k, sol); // coins x SOL stays constant, so one side is enough
      }
    });
  }
  function unstream(mint) {
    for (const address of [...subs.keys()]) {
      const c = coins.get(mint);
      if (!c || (address !== c.curve && address !== c.pool?.quoteVault)) continue;
      const id = subs.get(address);
      if (id != null && wsOpen) { say('accountUnsubscribe', [id]); byId.delete(id); }
      subs.delete(address);
    }
  }
  function streamTick() {
    if (ws && Date.now() - wsSeen > 8000) { const old = ws; ws = null; wsOpen = false; try { old.close(); } catch { /* gone */ } connect(); return; }
    if (!wsOpen) return;
    const want = new Set(hot);
    for (const c of coins.values()) if (!want.has(c.mint)) { const a = streamAddress(c); if (a && subs.has(a)) unstream(c.mint); }
    if (subs.size >= FEED.streamCoins) return;
    for (const mint of hot) {
      const c = coins.get(mint), address = c && streamAddress(c);
      if (!address || subs.has(address)) continue;
      subs.set(address, null);
      asks.set(say('accountSubscribe', [address, { encoding: 'base64', commitment: 'processed' }]), { address, mint });
      return; // one at a time keeps the free server happy
    }
  }

  // ---- launches and migrations
  let pump = null;
  function connectPump(wait = 500) {
    if (stopped) return;
    const mine = pump = new WebSocket(PUMPPORTAL);
    let opened = 0;
    stats.pumpAt = Date.now();
    mine.onopen = () => { if (mine !== pump) return; opened = Date.now(); mine.send('{"method":"subscribeNewToken"}'); mine.send('{"method":"subscribeMigration"}'); };
    mine.onerror = () => {};
    mine.onclose = () => { if (mine === pump) setTimeout(connectPump, wait, opened ? 500 : Math.min(30_000, wait * 2)); };
    mine.onmessage = safely((e) => {
      if (mine !== pump) return;
      stats.pumpAt = Date.now();
      const m = JSON.parse(e.data);
      if (m.txType === 'create' && m.pool === 'pump') onCreate(m);
      else if (m.txType === 'migrate') onMigrate(m);
    });
  }
  /** New coins arrive every few seconds, so a long silence means the line is dead even when it looks open. */
  function pumpTick() { if (Date.now() - stats.pumpAt < FEED.quietMs) return; const old = pump; connectPump(); try { old?.close(); } catch { /* gone */ } }

  return {
    start() { connect(); connectPump(); timers.push(setInterval(poll, FEED.pollGapMs), setInterval(streamTick, 130), setInterval(pumpTick, 5000)); },
    stop() { stopped = true; timers.forEach(clearInterval); try { ws?.close(); pump?.close(); } catch { /* gone */ } },
    add, drop, has: (mint) => coins.has(mint),
    setHot(list) { hot = list.filter((m) => coins.has(m)).slice(0, FEED.streamCoins); },
    fast: (mint) => { const c = coins.get(mint), a = c && streamAddress(c); return Boolean(wsOpen && a && subs.get(a) != null); },
    accounts: () => [...coins.values()].reduce((n, c) => n + (c.migrated ? 2 : 1), 0),
    status: () => ({ ...stats, watching: coins.size, streaming: [...subs.values()].filter((v) => v != null).length, live: Date.now() - stats.pollAt < 5000, launches: pump?.readyState === 1 })
  };
}

/** Jupiter: names, pictures and the facts the safety checks need. */
let jupWait = 0;
export async function jup(path, body) {
  if (Date.now() < jupWait) throw new Error('Jupiter asked us to slow down');
  const res = await fetch(JUP + path, { signal: AbortSignal.timeout(6000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  if (res.status === 429) { jupWait = Date.now() + 1000 * (Number(res.headers.get('retry-after')) || 20); throw new Error('Jupiter asked us to slow down'); }
  if (!res.ok) throw new Error(`Jupiter answered ${res.status}`);
  return res.json();
}

async function accounts(keys) {
  const parts = await Promise.all(Array.from({ length: Math.ceil(keys.length / 100) }, async (_, i) => {
    const part = keys.slice(i * 100, i * 100 + 100);
    const res = await fetch(HTTP_RPC, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [part, { encoding: 'base64', commitment: 'confirmed' }] }) });
    const { result } = await res.json();
    if (!Array.isArray(result?.value)) throw new Error('Solana did not answer'); // never mistake a failed read for "holds nothing"
    return result.value;
  }));
  return parts.flat().map((v) => (v ? Buffer.from(v.data[0], 'base64') : null));
}
const homes = new Map(); // where each creator keeps its own coin
/** Who controls each coin and how much its creator holds, from the chain. Takes [{ mint, dev, program }]. */
export async function mintFacts(list) {
  if (homes.size > 5000) homes.clear();
  const home = list.map((c) => {
    if (!c.dev || ![TOKEN, TOKEN_2022].includes(c.program)) return null;
    if (!homes.has(c.mint)) homes.set(c.mint, walletAddress(c.dev, c.mint, c.program));
    return homes.get(c.mint);
  });
  const keys = [...list.map((c) => c.mint), ...home.filter(Boolean)], data = await accounts(keys), at = new Map(keys.map((k, i) => [k, data[i]]));
  return new Map(list.map((c, i) => {
    const facts = at.get(c.mint) ? readMint(at.get(c.mint)) : null;
    if (!facts) return [c.mint, null];
    const held = home[i] && at.get(home[i]) ? Number(readAmount(at.get(home[i])) ?? NaN) : home[i] ? 0 : NaN; // no account means it holds none
    return [c.mint, { ...facts, devPct: facts.supply > 0 && Number.isFinite(held) ? (100 * held) / facts.supply : null }];
  }));
}

/** Asks Jupiter what selling this many coins would really pay. Null when it cannot be sold. */
export async function sellQuote(mint, tokens) {
  const amount = Math.floor(tokens * 1e6);
  const res = await fetch(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${mint}&outputMint=${WSOL}&amount=${amount}&slippageBps=500`, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) return null;
  const out = Number((await res.json()).outAmount) / 1e9;
  return out > 0 ? out : null;
}
