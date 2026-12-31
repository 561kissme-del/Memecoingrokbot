// Grokbot's working day. Six mini Grokbots share the job; every event they send to the screen really happened.
//   scout finds coins · guard checks safety · tape reads the trading · brain learns · trader buys · closer sells
import { Worker } from 'node:worker_threads';
import { BOOK, FEED, LEARN, MOMENT, PLANS, PLAN_IDS } from './config.js';
import { createFeed, jup } from './feed.js';
import { featuresOf, flows, priceAt } from './features.js';
import { guard, readAudit } from './guard.js';
import { decide, proof, stats } from './learner.js';
import { netPct, openSim, stepSim, stopPrice } from './sim.js';
import { WSOL } from './solana.js';

const round = (v, d = 2) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);
const day = (t) => new Date(t).toISOString().slice(0, 10);

export function createEngine({ store, getIdeas, onLesson = () => {}, now = () => Date.now(), makeFeed = createFeed, ask = jup }) {
  const coins = new Map();
  const events = [];
  let seq = store.get('seq', 0), sol = { usd: 0, at: 0 }, paused = store.get('paused', false), studying = false, lastPractice = 0, worker = null;
  let champion = store.get('champion'), student = store.get('student'), ideas = [], ideaProblems = [];
  const book = store.get('book') || { cash: BOOK.startUsd, day: day(now()), dayStart: BOOK.startUsd, curve: [[now(), BOOK.startUsd]] };
  const count = store.get('count') || { seen: 0, migrated: 0, refused: 0, checked: 0, voided: 0, since: now() };
  const open = []; // balance and practice trades; the balance ones survive a restart
  let lastLessonCoins = store.get('lastLessonCoins', 0);
  const timers = [];

  function say(bot, kind, coin, text, extra = {}) {
    events.push({ id: ++seq, t: now(), bot, kind, mint: coin?.mint, sym: coin?.sym, icon: coin?.icon, text, ...extra });
    if (events.length > 240) events.shift();
  }

  // ---- scout
  function track(mint, info, migrated) {
    let c = coins.get(mint);
    if (!c) {
      c = { mint, sym: '?', name: '', icon: null, bornAt: now(), migrated, s: [], audit: null, moments: [], taken: 0, lastMoment: 0, firstAt: now(), activeAt: now(), guard: guard(null) };
      coins.set(mint, c);
    }
    Object.assign(c, info);
    if (migrated) c.migrated = true;
    feed.add(mint, c.migrated);
    return c;
  }
  const busy = (c) => c.moments.length > 0 || open.some((o) => o.mint === c.mint);
  function forget(c) { if (busy(c)) return false; feed.drop(c.mint); coins.delete(c.mint); return true; }

  function makeRoom() {
    const t = now();
    for (const c of coins.values()) {
      const quiet = t - c.activeAt, l = c.s.at(-1)?.l ?? 0;
      if ((quiet > 60_000 && l < 1.5) || quiet > 240_000 || (!c.s.length && t - c.firstAt > 60_000)) forget(c);
    }
    let over = feed.accounts() - FEED.maxAccounts;
    if (over > 0) for (const c of [...coins.values()].sort((a, b) => a.activeAt - b.activeAt)) { if (over <= 0) break; if (forget(c)) over -= c.migrated ? 2 : 1; }
  }

  const feed = makeFeed({
    onCreate(m) {
      count.seen++;
      const c = track(m.mint, { sym: String(m.symbol || '?').slice(0, 16), name: String(m.name || '').slice(0, 48), bornAt: now() }, false);
      say('scout', 'new', c, `New coin ${c.sym}`);
    },
    onMigrate(m) {
      count.migrated++;
      const c = track(m.mint, { migratedAt: now() }, true);
      c.activeAt = now();
      say('scout', 'migrate', c, `${c.sym === '?' ? 'A coin' : c.sym} just migrated`);
    },
    onFinished(mint) { const c = coins.get(mint); if (c) { c.activeAt = now(); track(mint, { migratedAt: now() }, true); } },
    onLost(mint) { const c = coins.get(mint); if (c) { count.voided += c.moments.length; c.moments = []; c.lost = true; } },
    onPrice(mint, t, p, l, migrated) {
      const c = coins.get(mint);
      if (!c) return;
      const last = c.s.at(-1);
      if (!last || last.p !== p || last.l !== l || last.m !== migrated) {
        c.s.push({ t, p, l, m: migrated });
        if (last) c.activeAt = t;
        if (c.s.length > 200 && c.s[0].t < t - FEED.keepMs) c.s.splice(0, 100);
      }
      c.seenAt = t;
      step(c, t, p, l);
    }
  });

  // ---- every price moves the open trades of that coin forward
  const depth = (l) => 2 * l * sol.usd;
  function step(c, t, p, l) {
    for (const m of [...c.moments]) {
      for (const plan of PLAN_IDS) {
        if (m.y[plan] !== undefined) continue;
        const done = stepSim(m.sims[plan], t, p, depth(l));
        if (m.sims[plan].worstGap > FEED.gapVoidMs) { m.void = true; break; }
        if (done) m.y[plan] = round(done.pct, 3);
      }
      if (m.void) { count.voided++; c.moments.splice(c.moments.indexOf(m), 1); continue; }
      if (PLAN_IDS.every((k) => m.y[k] !== undefined)) {
        store.addMoment({ mint: c.mint, sym: c.sym, t: m.t, end: t, safe: m.safe, x: m.x, y: m.y });
        c.moments.splice(c.moments.indexOf(m), 1);
      }
    }
    for (const o of open.filter((o) => o.mint === c.mint)) {
      const wasOpen = o.sim.entry !== null;
      const done = stepSim(o.sim, t, p, depth(l));
      if (!wasOpen && o.sim.entry !== null) say('trader', 'filled', c, `Bought ${c.sym}`, { book: o.book, usd: o.usd });
      if (done) close(o, c, done);
    }
  }

  // ---- tape: choose moments worth studying, and ask the brain about them
  function readTape() {
    const t = now();
    if (!sol.usd) return;
    for (const c of coins.values()) {
      if (!c.s.length || c.guard.state === 'waiting' || c.lost || t - (c.seenAt || 0) > 4000 || t - c.lastMoment < MOMENT.gapMs || t - c.firstAt < MOMENT.minAgeMs) continue;
      const last = c.s.at(-1);
      if (last.p * 1e9 * sol.usd < MOMENT.minMcap || flows(c.s, t - 30_000, t).n < MOMENT.minActive30) continue;
      c.lastMoment = t;
      const x = featuresOf(c, t, sol.usd), safe = c.guard.state === 'safe';
      for (const k in x) x[k] = round(x[k], 4);
      if (c.taken < MOMENT.maxPerCoin) {
        c.taken++;
        c.moments.push({ t, x, safe, y: {}, sims: Object.fromEntries(PLAN_IDS.map((k) => [k, openSim(PLANS[k], t, MOMENT.usd)])) });
      }
      if (!safe) continue;
      say('tape', 'read', c, `${c.sym}: ${Math.round(x.buyShare30 * 100)}% of the last 30 s was buying`, { v: round(x.buyShare30, 2) });
      think(c, x, t);
    }
  }

  // ---- trader
  const worth = (o) => { const p = coins.get(o.mint)?.s.at(-1); return p ? netPct(o.sim, p.p, depth(p.l)) : 0; };
  const equity = () => book.cash + open.filter((o) => o.book === 'balance').reduce((a, o) => a + o.usd * (1 + worth(o) / 100), 0);
  function think(c, x, t) {
    if (paused || open.some((o) => o.mint === c.mint)) return;
    if (champion) {
      const d = decide(champion, x);
      if (d.buy) {
        const mine = open.filter((o) => o.book === 'balance'), eq = equity();
        if (eq < book.dayStart * (1 - BOOK.dayLossPct)) { say('trader', 'skip', c, `Skipped ${c.sym}: today's loss limit is reached`); return; }
        if (mine.length >= BOOK.maxOpen) return;
        buy(c, d.plan, 'balance', Math.min(book.cash, eq * BOOK.betPct), champion.id, t);
        return;
      }
    }
    if (t - lastPractice < BOOK.practiceGapMs || open.filter((o) => o.book === 'practice').length >= BOOK.practiceOpen) return;
    // Practice follows the newest student. Before the first lesson it buys coins with more buying than selling.
    const d = student && Number.isFinite(student.threshold) ? decide(student, x) : { buy: x.buyShare30 > 0.6 && x.ret30 > 0, plan: 'swing' };
    if (!d.buy) return;
    lastPractice = t;
    buy(c, d.plan, 'practice', BOOK.practiceUsd, student?.id || 'starter', t);
  }
  function buy(c, plan, which, usd, brain, t) {
    if (usd < 1) return;
    if (which === 'balance') book.cash -= usd;
    open.push({ mint: c.mint, migrated: c.migrated, sym: c.sym, icon: c.icon, book: which, usd, brain, planId: plan, sim: openSim(PLANS[plan], t, usd) });
    say('trader', 'buy', c, `${which === 'balance' ? 'Buying' : 'Practice buy:'} ${c.sym} with $${usd.toFixed(2)}, plan ${PLANS[plan].name}`, { book: which, usd: round(usd), plan });
    save();
  }

  // ---- closer
  const WHY = { stop: 'hit the stop', target: 'reached the target', trail: 'fell back from its high', time: 'time was up' };
  function close(o, c, done) {
    open.splice(open.indexOf(o), 1);
    const pnl = (o.usd * done.pct) / 100;
    if (o.book === 'balance') { book.cash += o.usd + pnl; book.curve.push([now(), round(equity(), 4)]); if (book.curve.length > 2000) book.curve.splice(1, 1); }
    store.addTrade({ book: o.book, brain: o.brain, mint: o.mint, sym: c.sym, icon: c.icon, plan: o.planId, usd: o.usd, entry: o.sim.entry, exit: done.exit, pct: done.pct, pnl, opened: o.sim.openedAt, closed: done.closedAt, why: done.why });
    say('closer', 'sell', c, `Sold ${c.sym}: ${done.pct >= 0 ? '+' : ''}${done.pct.toFixed(1)}%, ${WHY[done.why]}`, { book: o.book, pct: round(done.pct, 1), usd: round(pnl), why: done.why });
    if (o.book === 'balance' && champion && o.brain === champion.id) {
      const s = stats(store.tradesOf('balance', champion.id));
      if (s.coins >= LEARN.demoteAfter && s.avg < LEARN.demoteBelow) {
        say('brain', 'demote', null, `${champion.name} lost ${(-s.avg).toFixed(1)}% a trade live, so it is retired`);
        champion = null; store.set('champion', null);
      }
    }
    save();
  }

  // ---- brain
  function maybeStudy(force = false) {
    const { coins: n } = store.count();
    if (studying || (!force && (n < LEARN.firstCoins || n - lastLessonCoins < LEARN.everyCoins)) || n < 40) return false;
    studying = true;
    refreshIdeas();
    say('brain', 'study', null, `Studying ${n} coins`);
    worker ||= new Worker(new URL('./learn-worker.js', import.meta.url));
    worker.removeAllListeners();
    worker.once('error', (e) => { studying = false; worker = null; console.error('[lesson]', e); });
    worker.once('message', (m) => {
      studying = false;
      if (!m.ok) { console.error('[lesson]', m.error); return; }
      lastLessonCoins = n; store.set('lastLessonCoins', n);
      const { student: s, winner, ...rest } = m.result;
      student = s; store.set('student', s);
      const learned = { ...rest, winner: winner?.id || null };
      store.addLesson(learned);
      if (winner && winner.id !== champion?.id) { champion = { ...winner, crownedAt: now() }; store.set('champion', champion); }
      const e = rest.exams[0];
      say('brain', 'lesson', null, winner ? `${winner.name} passed the exam and may now trade the balance`
        : e.coins ? `Lesson done: ${e.avg >= 0 ? '+' : ''}${e.avg.toFixed(1)}% a coin on ${e.coins} unseen coins. ${e.avg <= 0 ? 'Not good enough' : 'Not certain enough yet'}` : 'Lesson done: no pattern worth buying yet', { passed: Boolean(winner) });
      onLesson(learned);
    });
    worker.postMessage({ rows: store.rows(), champion, ideas, now: now() });
    return true;
  }
  function refreshIdeas() { const r = getIdeas(); ideas = r.ideas; ideaProblems = r.problems; }

  // ---- facts from Jupiter
  async function audits() {
    const t = now();
    const want = [...coins.values()].filter((c) => c.s.length && (c.guard.state === 'waiting' ? t - c.firstAt > 6000 && t - (c.askedAt || 0) > 8000 : t - c.audit.at > 45_000 && t - c.activeAt < 60_000))
      .sort((a, b) => (a.guard.state !== 'waiting') - (b.guard.state !== 'waiting') || b.activeAt - a.activeAt).slice(0, 60);
    const ids = [...(t - sol.at > 60_000 ? [WSOL] : []), ...want.map((c) => c.mint)];
    if (!ids.length) return;
    want.forEach((c) => { c.askedAt = t; });
    for (const a of await ask(`/v1/assets/search?query=${ids.join(',')}`)) {
      if (a.id === WSOL) { if (a.usdPrice > 0) sol = { usd: a.usdPrice, at: t }; continue; }
      const c = coins.get(a.id);
      if (!c) continue;
      const first = c.guard.state === 'waiting';
      c.audit = readAudit(a);
      c.guard = guard(c.audit);
      if (c.sym === '?') { c.sym = String(a.symbol || '?').slice(0, 16); c.name = String(a.name || '').slice(0, 48); }
      if (typeof a.icon === 'string' && a.icon.startsWith('https://static.datapi.jup.ag/')) c.icon = a.icon;
      if (first && c.guard.state !== 'waiting') {
        count.checked++;
        if (c.guard.state === 'unsafe') count.refused++;
        say('guard', c.guard.state, c, c.guard.state === 'safe' ? `${c.sym} passes all six checks` : `${c.sym} refused: ${c.guard.why}`, { checks: c.guard.checks.map((k) => [k.id, k.ok]) });
      }
    }
  }
  /** Busy coins that were launched before Grokbot was switched on. */
  async function busyCoins() {
    const { pools = [] } = await ask('/v1/pools/toptraded/5m?launchpads=pump.fun&limit=50');
    for (const p of pools) {
      const a = p.baseAsset;
      if (!a?.id || coins.has(a.id) || p.quoteAsset !== WSOL || a.launchpad !== 'pump.fun' || feed.accounts() > FEED.maxAccounts - 40) continue;
      const migrated = p.type === 'pumpfun-amm';
      if (!migrated && p.dex !== 'pump.fun') continue;
      track(a.id, { sym: String(a.symbol || '?').slice(0, 16), name: String(a.name || '').slice(0, 48), bornAt: Date.parse(a.firstPool?.createdAt || p.createdAt) || now() }, migrated);
    }
  }

  function save() {
    store.set('seq', seq); store.set('book', book); store.set('count', count);
    store.set('open', open.filter((o) => o.book === 'balance').map((o) => ({ ...o, migrated: coins.get(o.mint)?.migrated ?? o.migrated })));
  }
  const quiet = (name, fn) => { let running = false; return async () => { if (running) return; running = true; try { await fn(); } catch (e) { status[name] = e.message; } finally { running = false; } }; };
  const status = {};

  // ---- what the screen shows
  const spark = (c, ms = 180_000, n = 48) => { const t = now(), out = []; let i = 0, p = null; for (let k = 0; k <= n; k++) { const at = t - ms + (k * ms) / n; while (i < c.s.length && c.s[i].t <= at) p = c.s[i++].p; if (p !== null) out.push(p); } return out; };
  const card = (c) => { const l = c.s.at(-1); return { mint: c.mint, sym: c.sym, name: c.name, icon: c.icon, age: now() - c.bornAt, migrated: c.migrated, mcap: l ? Math.round(l.p * 1e9 * sol.usd) : null, guard: c.guard.state, why: c.guard.why, fast: feed.fast(c.mint) }; };
  const trade = (o) => { const c = coins.get(o.mint); return { mint: o.mint, sym: o.sym, icon: c?.icon ?? o.icon, book: o.book, usd: round(o.usd), plan: PLANS[o.planId].name, pct: round(worth(o), 1), entry: o.sim.entry, stop: stopPrice(o.sim), openedAt: o.sim.openedAt || o.sim.askedAt, maxMs: PLANS[o.planId].maxMs, line: c ? spark(c, Math.max(60_000, Math.min(300_000, now() - o.sim.askedAt + 40_000))) : [] }; };

  let slowAt = 0, slow = null;
  function slowParts() { // the parts that only change when a trade or lesson finishes
    if (slow && now() - slowAt < 2500) return slow;
    slowAt = now();
    const n = store.count(), lessons = store.lessons(24), recent = store.trades(160);
    const outcomes = store.outcomes(now() - 24 * 3600_000);
    const avg = (want) => { const s = stats(outcomes.filter((o) => Boolean(o.safe) === want).map((o) => ({ mint: o.mint, pct: PLAN_IDS.reduce((a, p) => a + o.y[p], 0) / PLAN_IDS.length }))); return { coins: s.coins, avg: round(s.avg, 1) }; };
    const flip = avg(true), live = champion ? proof(store.tradesOf('balance', champion.id), flip.avg) : null;
    const pr = stats(recent.filter((t) => t.book === 'practice')), bal = recent.filter((t) => t.book === 'balance');
    slow = {
      brain: {
        moments: n.n, coins: n.coins, first: LEARN.firstCoins, next: Math.max(LEARN.firstCoins, lastLessonCoins + LEARN.everyCoins), last: lastLessonCoins,
        lessons: lessons.map((l) => ({ at: l.at, coins: l.exams[0].coins, avg: round(l.exams[0].avg, 1), flip: round(l.exams[0].flip, 1), passed: Boolean(l.winner) })).reverse(),
        matters: lessons[0]?.matters || [], ideas: (lessons[0]?.exams || []).filter((e) => e.kind === 'idea').map((e) => ({ name: e.name, author: e.author, coins: e.coins, avg: round(e.avg, 1), passed: e.passed })),
        champion: champion && { name: champion.name, kind: champion.kind, since: champion.crownedAt }, live: live && { coins: live.coins, avg: round(live.avg, 1), low: round(live.low, 1), need: live.need, proven: live.proven }
      },
      flip, refused: avg(false), practice: { trades: pr.trades, coins: pr.coins, avg: round(pr.avg, 1), won: round(pr.won, 0) },
      balance: { trades: bal.length, won: bal.filter((t) => t.pct > 0).length },
      recent: recent.slice(0, 120).map((t) => ({ id: t.id, book: t.book, sym: t.sym, icon: t.icon, mint: t.mint, plan: PLANS[t.plan].name, pct: round(t.pct, 1), pnl: round(t.pnl), why: t.why, closed: t.closed, held: t.closed - t.opened }))
    };
    return slow;
  }

  function snapshot() {
    const t = now(), f = feed.status();
    const list = [...coins.values()].filter((c) => c.s.length);
    const active = list.filter((c) => c.guard.state === 'safe').map((c) => ({ c, v: flows(c.s, t - 60_000, t) })).sort((a, b) => b.v.buy + b.v.sell - a.v.buy - a.v.sell);
    return {
      t, paused, sol: round(sol.usd), start: BOOK.startUsd, equity: round(equity()), cash: round(book.cash), curve: book.curve.slice(-240),
      feed: { live: f.live, launches: f.launches, watching: f.watching, streaming: f.streaming, cycleMs: f.cycleMs, pollMs: f.pollMs, error: f.error || status.audits || null },
      count: { ...count }, studying, ideaProblems,
      trials: ideas.map((i) => ({ id: i.id, name: i.name, author: i.author, ...(slowParts().brain.ideas.find((e) => e.name === i.name) || {}) })),
      fresh: list.sort((a, b) => b.bornAt - a.bornAt).slice(0, 12).map(card),
      tape: active.slice(0, 6).map(({ c, v }) => ({ ...card(c), buy: round(v.buy, 1), sell: round(v.sell, 1), move: round((c.s.at(-1).p / (priceAt(c.s, t - 180_000) ?? c.s[0].p) - 1) * 100, 1), line: spark(c) })),
      open: open.map(trade).sort((a, b) => a.book.localeCompare(b.book)), ...slowParts()
    };
  }

  function coinDetail(mint) {
    const c = coins.get(mint);
    return c ? { ...card(c), checks: c.guard.checks, audit: c.audit, line: spark(c, 600_000, 200), features: c.audit && c.s.length ? featuresOf(c, now(), sol.usd) : null } : null;
  }

  return {
    async start() {
      refreshIdeas();
      feed.start();
      for (const o of store.get('open', [])) { open.push(o); track(o.mint, { sym: o.sym, icon: o.icon }, o.migrated); o.sim.seen = now(); }
      const a = quiet('audits', async () => { await audits(); status.audits = null; }), b = quiet('busy', busyCoins);
      a(); setTimeout(b, 1500);
      timers.push(setInterval(a, 2500), setInterval(b, 45_000), setInterval(makeRoom, 5000), setInterval(readTape, 1000), setInterval(() => maybeStudy(), 5000), setInterval(save, 10_000),
        setInterval(() => {
          const t = now(), held = open.map((o) => o.mint);
          const rest = [...coins.values()].filter((c) => c.guard.state === 'safe' && !held.includes(c.mint)).map((c) => [c.mint, flows(c.s, t - 30_000, t).n + c.moments.length * 5]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
          feed.setHot([...held, ...rest]);
          if (book.day !== day(t)) Object.assign(book, { day: day(t), dayStart: equity() });
        }, 2000));
    },
    stop() { timers.forEach(clearInterval); feed.stop(); worker?.terminate(); save(); },
    readTape, audits, // called by the tests
    snapshot, coinDetail, events: (since) => events.filter((e) => e.id > since),
    pause(v) { paused = Boolean(v); store.set('paused', paused); }, study: () => maybeStudy(true),
    report: () => ({ ...slowParts(), count, equity: equity(), champion, lessons: store.lessons(1)[0] || null, ideas, ideaProblems })
  };
}
