// The working day, at six desks: find, safety, flow, learn, buy, sell. Every event sent to the screen really happened.
// Grokbot's own mini bots sit at these desks. They live in /bots and are run by crew.js.
import { Worker } from 'node:worker_threads';
import { BOOK, COST, FEED, HEALTH, LEARN, MAX_AGE_MS, MOMENT, PLANS, PLAN_IDS } from './config.js';
import { BUZZ, noBuzz } from './buzz.js';
import { createCrew, earlyOf, recordOf } from './crew.js';
import { follow } from './history.js';
import { voteOf } from './minis.js';
import { createFeed, jup, mintFacts, sellQuote } from './feed.js';
import { featuresOf, flows, priceAt } from './features.js';
import { guard, readAudit } from './guard.js';
import { decide, proof, stats } from './learner.js';
import { lossesOf, reasonOf, REASONS } from './losses.js';
import { gate, newBook, remember, watchDrawdown } from './risk.js';
import { dueCheck, finishedChecks, noteCheck, position, SELL, wantsOut } from './seller.js';
import { netPct, openSim, stepSim, stopPrice } from './sim.js';
import { WSOL } from './solana.js';

const round = (v, d = 2) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);
const day = (t) => new Date(t).toISOString().slice(0, 10);

/** Bigger results move health more: 1 point per 10% won or lost, and never less than 1. */
/** The profit it must expect, after fees, before a practice buy. */
export const needed = (v) => Math.min(HEALTH.maxNeed, (100 - v) / HEALTH.perPercent);
export const healthStep = (pct) => (pct > 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(pct) / 10));

export function createEngine({ store, getIdeas, onLesson = () => {}, now = () => Date.now(), makeFeed = createFeed, ask = jup, chainFacts = mintFacts, quote = sellQuote, strategy, crew = createCrew(), buzz = noBuzz }) {
  const coins = new Map();
  const events = [];
  let seq = store.get('seq', 0), sol = { usd: 0, at: 0 }, studying = false, lastPractice = 0, worker = null;
  let minis = store.get('minis', {}), champion = store.get('champion'), student = store.get('student'), candidate = store.get('candidate'), failed = store.get('failed', {}), ideas = [], ideaProblems = [];
  const stretchFrom = strategy.raw?.prefilter?.finalStretchMinBondingPct ?? 55;
  const { limits, sizing } = strategy, start = sizing.startingBalanceSol ?? BOOK.startSol;
  const old = store.get('book'), book = old?.unit === 'SOL' ? old : newBook(start, now());
  const count = store.get('count') || { seen: 0, migrated: 0, refused: 0, checked: 0, voided: 0, since: now() };
  const practised = new Map(store.trades(300).reverse().map((t) => [t.mint, { t: t.closed, stop: t.why === 'stop' }])); // practice waits as long between two buys of a coin as the balance must
  const rested = (mint) => { const p = practised.get(mint); return !p || now() - p.t >= (p.stop ? limits.cooldownAfterStopLossSeconds : limits.cooldownPerTokenSeconds) * 1000; };
  const health = store.get('health') || { v: 100, won: 0, lost: 0, since: now() };
  health.life ||= 1; // at 0 it dies: no buying until it has studied more coins, then a new life starts
  const open = []; // balance and practice trades; the balance ones survive a restart
  const shadows = []; // what a coin would have made if a mini bot had not sold it early
  let studyAfter = 0, lastLessonCoins = store.get('lastLessonCoins', 0), lastRefreshCoins = store.get('lastRefreshCoins', lastLessonCoins);
  if (!store.get('minis') && lastRefreshCoins) lastRefreshCoins = Math.min(lastRefreshCoins, store.count().coins - LEARN.refreshCoins); // teach the mini brains right away the first time
  if (store.setAside) { // old coins just left the count, so the markers move with it: the exam stays 60 new coins apart, and it relearns without them now
    lastLessonCoins = store.count(store.lessons(1)[0]?.at ?? 0).coins; lastRefreshCoins = store.count().coins - LEARN.refreshCoins;
    store.set('lastLessonCoins', lastLessonCoins); store.set('lastRefreshCoins', lastRefreshCoins);
  }
  let seller = store.get('seller', { active: null, candidate: null, last: null }), sellerCoins = store.checkCount().coins; // learns when to sell early
  const timers = [];

  function say(job, kind, coin, text, extra = {}) {
    events.push({ id: ++seq, t: now(), job, kind, mint: coin?.mint, sym: coin?.sym, icon: coin?.icon, text, ...extra });
    if (events.length > 240) events.shift();
  }

  // ---- scout
  function track(mint, info, migrated) {
    let c = coins.get(mint);
    if (!c) {
      c = { mint, sym: '?', name: '', icon: null, bornAt: now(), migrated, s: [], audit: null, moments: [], taken: 0, lastMoment: 0, firstAt: now(), activeAt: now(), guard: guard(null, limits) };
      coins.set(mint, c);
    }
    Object.assign(c, info);
    if (migrated) c.migrated = true;
    feed.add(mint, c.migrated);
    return c;
  }
  const busy = (c) => c.moments.length > 0 || open.some((o) => o.mint === c.mint) || shadows.some((h) => h.mint === c.mint);
  function forget(c) { if (busy(c)) return false; rememberCoins([c]); feed.drop(c.mint); coins.delete(c.mint); return true; }

  function makeRoom() {
    const t = now();
    for (const c of coins.values()) {
      const quiet = t - c.activeAt, l = c.s.at(-1)?.l ?? 0;
      if (tooOld(c) || (quiet > 60_000 && l < 1.5) || quiet > 240_000 || (!c.s.length && t - c.firstAt > 60_000)) forget(c);
    }
    let over = feed.accounts() - FEED.maxAccounts;
    if (over > 0) for (const c of [...coins.values()].sort((a, b) => a.activeAt - b.activeAt)) { if (over <= 0) break; if (forget(c)) over -= c.migrated ? 2 : 1; }
  }

  const feed = makeFeed({
    onCreate(m) {
      count.seen++;
      const c = track(m.mint, { sym: String(m.symbol || '?').slice(0, 16), name: String(m.name || '').slice(0, 48), bornAt: now() }, false);
      say('find', 'new', c, `New coin ${c.sym}`);
    },
    onMigrate(m) {
      count.migrated++;
      const c = track(m.mint, { migratedAt: now() }, true);
      c.activeAt = now();
      say('find', 'migrate', c, `${c.sym === '?' ? 'A coin' : c.sym} just migrated`);
    },
    onFinished(mint) { const c = coins.get(mint); if (c) { c.activeAt = now(); track(mint, { migratedAt: now() }, true); } },
    onLost(mint) { const c = coins.get(mint); if (c) { count.voided += c.moments.length; c.moments = []; c.lost = true; } },
    onPrice(mint, t, p, l, migrated, progress) {
      const c = coins.get(mint);
      if (!c) return;
      const last = c.s.at(-1);
      if (!last || last.p !== p || last.l !== l || last.m !== migrated) {
        c.s.push({ t, p, l, m: migrated });
        if (last) c.activeAt = t;
        if (c.s.length > 200 && c.s[0].t < t - FEED.keepMs) c.s.splice(0, 100);
      }
      c.seenAt = t;
      if (progress !== null && progress !== undefined) c.progress = progress;
      step(c, t, p, l);
    }
  });

  // ---- every price moves the open trades of that coin forward
  const pool = (c, l) => (c.migrated ? l : l + 30); // SOL a trade pushes against; a new curve starts with 30 virtual SOL
  const depth = (c, l) => pool(c, l) * sol.usd;
  function step(c, t, p, l) {
    if (real().length && watchDrawdown(book, equity(), limits, t)) { say('buy', 'kill', null, `Kill switch: ${book.killed.why}`); save(); }
    for (const m of [...c.moments]) {
      for (const plan of PLAN_IDS) {
        if (m.y[plan] !== undefined) continue;
        const done = stepSim(m.sims[plan], t, p, depth(c, l), c.migrated);
        if (m.sims[plan].worstGap > FEED.gapVoidMs) { m.void = true; break; }
        if (done) m.y[plan] = round(done.pct, 3);
      }
      if (m.safe && !m.void) noteCheck(m, t, p, (sim) => round(netPct(sim, p, depth(c, l), c.migrated), 3), () => measure(c, t));
      if (m.void) { count.voided++; c.moments.splice(c.moments.indexOf(m), 1); continue; }
      if (PLAN_IDS.every((k) => m.y[k] !== undefined)) {
        store.addMoment({ mint: c.mint, sym: c.sym, t: m.t, end: t, safe: m.safe, x: m.x, y: m.y, said: m.said });
        if (m.safe) store.addChecks({ mint: c.mint, t: m.t, end: t }, finishedChecks(m));
        c.moments.splice(c.moments.indexOf(m), 1);
      }
    }
    for (const o of open.filter((o) => o.mint === c.mint)) {
      const wasOpen = o.sim.entry !== null;
      const done = stepSim(o.sim, t, p, depth(c, l), c.migrated);
      if (o.held && !o.heldDone) o.heldDone = stepSim(o.held, t, p, depth(c, l), c.migrated);
      if (!wasOpen && o.sim.entry !== null) say('buy', 'filled', c, `Bought ${c.sym}`, { book: o.book });
      if (done) close(o, c, done); else worthHolding(o, c, t, p);
    }
    for (const h of shadows.filter((h) => h.mint === c.mint)) {
      const done = h.done || stepSim(h.sim, t, p, depth(c, l), c.migrated);
      if (!done) continue;
      shadows.splice(shadows.indexOf(h), 1);
      if (h.sim.worstGap <= FEED.gapVoidMs) store.setHeld(h.id, round(done.pct, 3)); // a gap in the prices makes the comparison unfair
    }
  }

  const measure = (c, t) => { const x = featuresOf(c, t, sol.usd); for (const k in x) x[k] = round(x[k], 3); return x; };
  /** Asks the learned seller, at the same set times it was trained on. The balance only listens to one that passed both exams. */
  function worthHolding(o, c, t, p) {
    const s = seller.active || (o.book === 'practice' ? seller.candidate : null);
    if (!s || o.sim.sellAt !== null || !c.audit) return;
    const k = dueCheck(o.sim, t, o.k ?? -1);
    if (k === null) return;
    o.k = k;
    if (!wantsOut(s, o.planId, { ...measure(c, t), ...position(o.sim, t, p) })) return;
    o.held = structuredClone(o.sim); o.by = 'SELLER'; o.sim.why = 'bot'; o.sim.sellAt = t + COST.delayMs;
  }

  // ---- tape: choose moments worth studying, and ask the brain about them
  function readTape() {
    const t = now();
    if (!sol.usd) return;
    for (const c of coins.values()) {
      if (!c.s.length || c.guard.state === 'waiting' || c.lost || t - (c.seenAt || 0) > 4000 || t - c.lastMoment < MOMENT.gapMs || t - c.firstAt < MOMENT.minAgeMs) continue;
      if (!mayTrade(c)) continue;
      const last = c.s.at(-1);
      if (last.p * 1e9 * sol.usd < MOMENT.minMcap || flows(c.s, t - 30_000, t).n < MOMENT.minActive30) continue;
      c.lastMoment = t;
      const x = featuresOf(c, t, sol.usd), safe = c.guard.state === 'safe';
      for (const k in x) x[k] = round(x[k], 4);
      if (!safe) { study(c, x, safe); continue; }
      say('flow', 'read', c, `${c.sym}: ${Math.round(x.buyShare30 * 100)}% of the last 30 s was buying`, { v: round(x.buyShare30, 2) });
      if (!crew.size && !buzz.on) { study(c, x, safe); think(c, x, null); continue; }
      crew.review(inputFor(c, x)).then(({ reports, veto: no }) => {
        const extra = buzz.look(c), veto = no || buzz.veto(extra);
        Object.assign(reports, extra); // the clock starts after the bots have answered, so slow bots pay for being slow
        for (const [id, rep] of Object.entries(reports)) x[`bot:${id}`] = rep.score;
        c.reports = reports;
        c.said = Object.fromEntries(Object.entries(reports).map(([id, rep]) => [id, rep.verdict]));
        study(c, x, safe, c.said);
        think(c, x, veto);
        if (!veto && x.mcap >= BUZZ.minMcap && x.buyShare30 > 0.5) lookUp(c);
      }).catch((e) => console.error('[crew]', e));
    }
  }
  /** Asks Grok about a coin. The answer takes a while, so it counts from the coin's next look onwards. */
  async function lookUp(c, again = false) {
    const r = await buzz.check({ mint: c.mint, name: c.name, sym: c.sym, bornAt: c.bornAt, links: c.audit?.links }, { again });
    if (r) say('flow', 'buzz', c, `${c.sym} on X: ${r.evidence[0] || r.details.summary || 'nothing found'}`);
  }
  function study(c, x, safe, said = null) {
    if (c.taken >= MOMENT.maxPerCoin || coins.get(c.mint) !== c || c.lost) return;
    c.taken++;
    const t = now();
    c.moments.push({ t, x, safe, said, y: {}, sims: Object.fromEntries(PLAN_IDS.map((k) => [k, openSim(PLANS[k], t, BOOK.practiceSol * sol.usd)])) });
  }
  const tooOld = (c) => now() - c.bornAt >= MAX_AGE_MS;
  const bornOf = (a) => Date.parse(a.firstPool?.createdAt) || null;
  /** The owner wants only Final Stretch and Migrated coins under 5 days old, so nothing else is bought or studied. */
  const mayTrade = (c) => stage(c) !== 'new' && !tooOld(c);
  const stage = (c) => (c.migrated ? 'migrated' : (c.progress ?? 0) >= stretchFrom ? 'stretch' : 'new');
  const inputFor = (c, x, trade = null) => ({
    coin: { mint: c.mint, sym: c.sym, name: c.name, stage: stage(c), progress: c.migrated ? 100 : c.progress ?? null, ageMinutes: (now() - c.bornAt) / 60_000, links: c.audit?.links || {} },
    now: now(), solUsd: sol.usd, features: x, audit: c.audit, prices: c.s.slice(-600).map((v) => ({ t: v.t, price: v.p, sol: v.l })), trade,
    history: store.history({ mint: c.mint, dev: c.dev, name: c.name, links: c.audit?.links, first: Math.min(c.firstAt, c.bornAt) }),
    attention: buzz.fresh(c.mint), trends: buzz.topics()
  });

  // ---- trader
  // A running total of practice trades, for the owner to watch. It never decides anything and never touches the balance.
  let practice = store.get('practice');
  function practiceBook() {
    if (!practice && sol.usd > 0) { // the first time, count every practice trade so far. Their SOL price was not saved, so today's is used
      let v = BOOK.practiceStart; const curve = [];
      for (const t of store.trades(1e6).reverse()) if (t.book === 'practice') curve.push([t.closed, round(v += t.pnl / sol.usd, 4)]);
      practice = { v, curve: curve.slice(-2000) }; store.set('practice', practice);
    }
    return practice;
  }
  const practiceWorth = () => practiceBook() && practice.v + open.filter((o) => o.book === 'practice').reduce((a, o) => a + (o.sol * worth(o)) / 100, 0);
  const worth = (o) => { const c = coins.get(o.mint), p = c?.s.at(-1); return p ? netPct(o.sim, p.p, depth(c, p.l), c.migrated) : 0; };
  const real = () => open.filter((o) => o.book === 'balance');
  const equity = () => book.cash + real().reduce((a, o) => a + o.sol * (1 + worth(o) / 100), 0);
  const ticket = (c, want) => gate({ t: now(), book, equity: equity(), held: real().map((o) => o.sol), mint: c.mint, want, depth: pool(c, c.s.at(-1).l), priceAge: now() - (c.seenAt || 0), limits, sizing });
  const skipped = (c, why) => { say('buy', 'skip', c, `Skipped ${c.sym}: ${why}`); };

  async function think(c, x, veto) {
    if (health.dead) return;
    if (c.buying || open.some((o) => o.mint === c.mint)) return;
    const d = champion ? decide(champion, x) : null;
    if (d?.buy) {
      if (veto) { skipped(c, `${veto.id} said no, ${veto.why}`); return; }
      const wish = Number(c.reports?.SIZE?.details?.sizeSol);
      const want = wish > 0 ? wish : (equity() * sizing.basePositionPctOfEquity) / 100;
      const ok = ticket(c, want);
      if (!ok.ok) { skipped(c, ok.why); return; }
      if (!(await sellable(c, ok.sol))) { skipped(c, 'no proof that it can be sold'); return; }
      const again = ticket(c, want); // the world may have changed while asking
      if (again.ok && !open.some((o) => o.mint === c.mint)) buy(c, d.plan, 'balance', again.sol, champion.id);
      return;
    }
    if (book.killed || veto || !rested(c.mint) || now() - lastPractice < BOOK.practiceGapMs || open.filter((o) => o.book === 'practice').length >= BOOK.practiceOpen) return;
    // Practice follows the newest student. Before the first lesson it buys coins with more buying than selling.
    const own = student && decide(student, x); // it decides for itself, and stays out when it expects a loss
    const e = student ? { ...own, buy: own.score > Math.max(needed(health.v), Number.isFinite(student.threshold) ? student.threshold : 0) } : { buy: x.buyShare30 > 0.6 && x.ret30 > 0, plan: 'swing' };
    if (!e.buy) return;
    const vote = voteOf(minis, x);
    if (!vote.ok) { count.votedDown = (count.votedDown || 0) + 1; skipped(c, `${vote.no.join(', ')} voted no`); return; }
    if (!student && c.reports?.BUZZ?.details.hold) e.plan = 'runner'; // real news behind it: practise giving it more time
    lastPractice = now();
    if (await sellable(c, BOOK.practiceSol)) buy(c, e.plan, 'practice', BOOK.practiceSol, student?.id || 'starter');
  }
  /** A real quote for selling the same amount. Under 85% of its value, or no quote, means no buy. */
  async function sellable(c, size) {
    c.buying = true;
    try { const out = await quote(c.mint, size / c.s.at(-1).p); return out !== null && out >= size * 0.85; } catch { return false; } finally { c.buying = false; }
  }
  function buy(c, plan, which, size, brain) {
    if (!mayTrade(c)) return; // may have slipped back while the bots were thinking
    if (which === 'balance') { book.cash -= size; remember(book, c.mint, now()); }
    open.push({ mint: c.mint, migrated: c.migrated, sym: c.sym, icon: c.icon, book: which, sol: size, brain, said: c.reports ? Object.fromEntries(Object.entries(c.reports).map(([id, r]) => [id, { verdict: r.verdict, score: r.score }])) : null, planId: plan, sim: openSim(PLANS[plan], now(), size * sol.usd) });
    say('buy', 'buy', c, `${which === 'balance' ? 'Buying' : 'Practice buy:'} ${c.sym} with ${size.toFixed(3)} SOL, plan ${PLANS[plan].name}`, { book: which, sol: round(size, 3), plan });
    save();
  }
  let watching = false;
  async function watchHeld() { // bots with watch() look at every held coin
    if (watching || (!crew.size && !buzz.on)) return;
    watching = true;
    try {
      for (const o of [...open]) {
        const c = coins.get(o.mint);
        if (!c?.audit || !c.s.length || o.sim.entry === null || o.sim.sellAt !== null) continue;
        if (buzz.on && !o.asked && now() - o.sim.openedAt > BUZZ.recheckMs) { o.asked = true; lookUp(c, true); }
        const news = buzz.sell(c.mint), out = news ? { id: 'BUZZ', why: news } : await crew.watch(inputFor(c, featuresOf(c, now(), sol.usd), { pct: worth(o), heldSeconds: (now() - o.sim.openedAt) / 1000, plan: o.planId }));
        if (out && o.sim.sellAt === null) { o.held = structuredClone(o.sim); o.sim.why = 'bot'; o.by = out.id; o.sim.sellAt = now() + 1000; }
      }
    } finally { watching = false; }
  }

  // ---- closer
  const WHY = { stop: 'hit the stop', target: 'reached the target', trail: 'fell back from its high', time: 'time was up', bot: 'a mini bot said sell' };
  function close(o, c, done) {
    open.splice(open.indexOf(o), 1);
    const pnl = (o.sol * done.pct) / 100;
    if (o.book === 'balance') { book.cash += o.sol + pnl; remember(book, o.mint, now(), done.why === 'stop'); book.curve.push([now(), round(equity(), 4)]); if (book.curve.length > 2000) book.curve.splice(1, 1); }
    else if (practiceBook()) { practice.v += pnl; practice.curve.push([now(), round(practice.v, 4)]); if (practice.curve.length > 2000) practice.curve.shift(); store.set('practice', practice); }
    const win = done.pct > 0; health[win ? 'won' : 'lost']++;
    if (!health.dead) { // a trade that closes after it died cannot bring it back
      health.last = healthStep(done.pct); health.v = Math.max(0, Math.min(100, health.v + health.last));
      if (health.v === 0) { health.dead = { at: now(), coins: store.count().coins }; say('learn', 'died', null, `Grokbot died in life ${health.life}. No buying until it has studied ${HEALTH.restCoins} more coins`); }
    }
    store.set('health', health);
    const id = store.addTrade({ book: o.book, brain: o.brain, mint: o.mint, sym: c.sym, icon: c.icon, plan: o.planId, usd: o.sol * sol.usd, entry: o.sim.entry, exit: done.exit, pct: done.pct, pnl: pnl * sol.usd, opened: o.sim.openedAt, closed: done.closedAt, why: done.why, bot: done.why === 'bot' ? o.by : null, said: o.said, best: round((o.sim.peak / o.sim.entry - 1) * 100, 2) });
    practised.set(o.mint, { t: now(), stop: done.why === 'stop' });
    if (done.why === 'bot' && o.held) shadows.push({ id, mint: o.mint, sim: o.held, done: o.heldDone });
    say('sell', 'sell', c, `Sold ${c.sym}: ${done.pct >= 0 ? '+' : ''}${done.pct.toFixed(1)}%, ${done.why === 'bot' && o.by === 'SELLER' ? 'it no longer looked worth holding' : WHY[done.why]}`, { book: o.book, pct: round(done.pct, 1), why: done.why });
    if (o.by === 'SELLER' && (seller.active || seller.candidate)) { // selling early must keep beating holding, or it stops
      const e = earlyOf(store.early(), 'SELLER', stats);
      if (e.coins >= SELL.retireAfter && e.gain < 0) { seller = { active: null, candidate: null, last: seller.last }; store.set('seller', seller); say('learn', 'demote', null, 'Selling early did worse than holding, so it goes back to learning'); }
    }
    if (o.book === 'balance' && champion && o.brain === champion.id) {
      const s = stats(store.tradesOf('balance', champion.id));
      if (s.coins >= LEARN.demoteAfter && s.avg < LEARN.demoteBelow) {
        say('learn', 'demote', null, `${champion.name} lost ${(-s.avg).toFixed(1)}% a trade live, so it is retired`);
        champion = null; store.set('champion', null);
      }
    }
    save();
  }

  // ---- brain
  function reborn(n) {
    if (!health.dead || n < health.dead.coins + HEALTH.restCoins) return;
    Object.assign(health, { v: 100, won: 0, lost: 0, last: 0, since: now(), life: health.life + 1, dead: null }); store.set('health', health);
    say('learn', 'reborn', null, `Life ${health.life} starts. It kept everything it learned`);
  }
  function maybeStudy(force = false) {
    const { coins: n } = store.count(), exam = force || n - lastLessonCoins >= LEARN.everyCoins;
    // Between exams it only refreshes what it knows. Those runs are never graded, so they give no extra chances to pass by luck.
    if (studying || (!force && now() < studyAfter) || (!force && (n < LEARN.firstCoins || (!exam && n - lastRefreshCoins < LEARN.refreshCoins))) || n < 40) return false;
    studying = true;
    refreshIdeas();
    say('learn', 'study', null, `Studying ${n} coins`);
    worker ||= new Worker(new URL('./learn-worker.js', import.meta.url));
    worker.removeAllListeners();
    worker.once('error', (e) => { studying = false; worker = null; studyAfter = now() + 10 * 60_000; console.error('[lesson]', e); });
    worker.once('message', (m) => {
      studying = false;
      if (!m.ok) { studyAfter = now() + 10 * 60_000; console.error('[lesson]', m.error); return; }
      lastRefreshCoins = n; store.set('lastRefreshCoins', n);
      if (m.minis) { minis = m.minis; store.set('minis', minis); }
      reborn(n);
      if (!exam) { student = m.result.student; store.set('student', student); say('learn', 'refresh', null, `Learned from its latest results, ${n} coins in all`); return; }
      lastLessonCoins = n; store.set('lastLessonCoins', n);
      const { student: s, winner, candidate: next, ...rest } = m.result, { second } = rest;
      student = s; store.set('student', s);
      const learned = { ...rest, winner: winner?.id || null, candidate: next?.id || null };
      store.addLesson(learned);
      if (second?.done && !second.passed) { failed = { ...failed, [second.id]: now() }; store.set('failed', failed); }
      const news = next && next.id !== candidate?.id ? next : null;
      candidate = next; store.set('candidate', candidate);
      if (winner && winner.id !== champion?.id) { champion = { ...winner, crownedAt: now() }; store.set('champion', champion); }
      if (m.seller) {
        const { active, candidate: trying, first, second: again } = m.seller, was = seller.active?.id;
        seller = { active, candidate: trying, last: first || again ? { at: m.seller.at, coins: m.seller.coins, first, second: again } : seller.last }; store.set('seller', seller);
        if (active && active.id !== was) say('learn', 'seller', null, 'It learned when to sell early, and passed both exams');
        else if (first) say('learn', 'seller', null, first.passed ? 'Selling early passed its first exam. Practice trades now use it' : `Selling early is not good enough yet: ${first.gain >= 0 ? '+' : ''}${first.gain.toFixed(1)}% a coin against holding`);
      }
      const e = rest.exams[0];
      say('learn', 'lesson', null, winner ? `${winner.name} passed both exams and may now trade the balance`
        : second?.done ? `${second.name} failed the second exam: ${second.avg >= 0 ? '+' : ''}${second.avg.toFixed(1)}% a coin on ${second.coins} new coins`
        : news ? `${news.name} passed the first exam. The second one uses only new coins`
        : e.coins ? `Lesson done: ${e.avg >= 0 ? '+' : ''}${e.avg.toFixed(1)}% a coin on ${e.coins} unseen coins. ${e.avg <= 0 ? 'Not good enough' : 'Not certain enough yet'}` : 'Lesson done: no pattern worth buying yet', { passed: Boolean(winner) });
      onLesson(learned);
    });
    worker.postMessage({ bots: [...crew.bots, ...buzz.info()].map((b) => b.id).filter((id) => id !== 'EXIT'), rows: store.rows(), champion, candidate, failed, ideas, now: now(), seller: exam && store.checkCount().coins >= SELL.firstCoins ? { rows: store.checks(), candidate: seller.candidate, active: seller.active } : null });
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
    const assets = await ask(`/v1/assets/search?query=${ids.join(',')}`), known = assets.filter((a) => a.id !== WSOL && coins.has(a.id));
    const chain = known.length ? await chainFacts(known.map((a) => ({ mint: a.id, dev: a.dev, program: a.tokenProgram }))) : new Map();
    for (const a of assets) {
      if (a.id === WSOL) { if (a.usdPrice > 0) sol = { usd: a.usdPrice, at: t }; continue; }
      const c = coins.get(a.id);
      if (!c) continue;
      if (typeof a.dev === 'string') c.dev = a.dev;
      if (bornOf(a)) c.bornAt = Math.min(c.bornAt, bornOf(a)); // a coin first seen when it migrates can be much older than that
      const first = c.guard.state === 'waiting';
      c.audit = readAudit(a, chain.get(c.mint) || null);
      c.guard = guard(c.audit, limits);
      if (c.sym === '?') { c.sym = String(a.symbol || '?').slice(0, 16); c.name = String(a.name || '').slice(0, 48); }
      if (typeof a.icon === 'string' && a.icon.startsWith('https://static.datapi.jup.ag/')) c.icon = a.icon;
      if (first && c.guard.state !== 'waiting') {
        count.checked++;
        if (c.guard.state === 'unsafe') count.refused++;
        say('safety', c.guard.state, c, c.guard.state === 'safe' ? `${c.sym} passes all eight checks` : `${c.sym} refused: ${c.guard.why}`, { checks: c.guard.checks.map((k) => [k.id, k.ok]) });
      }
    }
  }
  /** Busy coins that were launched before Grokbot was switched on. */
  async function busyCoins() {
    const { pools = [] } = await ask('/v1/pools/toptraded/5m?launchpads=pump.fun&limit=50');
    for (const p of pools) {
      const a = p.baseAsset;
      if (!a?.id || coins.has(a.id) || p.quoteAsset !== WSOL || a.launchpad !== 'pump.fun' || feed.accounts() > FEED.maxAccounts - 40) continue;
      const bornAt = bornOf(a) || Date.parse(p.createdAt) || now();
      if (now() - bornAt >= MAX_AGE_MS) continue; // leaves room to read younger coins more often
      const migrated = p.type === 'pumpfun-amm';
      if (!migrated && p.dex !== 'pump.fun') continue;
      track(a.id, { sym: String(a.symbol || '?').slice(0, 16), name: String(a.name || '').slice(0, 48), bornAt }, migrated);
    }
  }

  /** Fills Final Stretch and Migrated with coins that launched before Grokbot was switched on. */
  async function boardCoins() {
    const pads = { launchpads: ['pump.fun'] };
    const data = await ask('/v1/pools/gems', { aboutToGraduate: { timeframe: '5m', minMcap: 6000, ...pads }, graduated: { timeframe: '1h', minMcap: 6000, ...pads } });
    for (const [key, migrated] of [['aboutToGraduate', false], ['graduated', true]]) for (const p of (data[key]?.pools || []).slice(0, 30)) {
      const a = p.baseAsset;
      if (!a?.id || coins.has(a.id) || a.launchpad !== 'pump.fun' || feed.accounts() > FEED.maxAccounts - 20) continue;
      const bornAt = bornOf(a) || Date.parse(p.createdAt) || now();
      if (now() - bornAt >= MAX_AGE_MS) continue; // leaves room to read younger coins more often
      track(a.id, { sym: String(a.symbol || '?').slice(0, 16), name: String(a.name || '').slice(0, 48), bornAt }, migrated);
    }
  }

  // ---- memory: what happened to every coin, so its creator can be recognised later
  let savedAt = 0;
  function rememberCoins(list) {
    const t = now(), keep = list.filter((c) => c.s.length && c.sym !== '?').map((c) => { c.past = follow(c.past, c.s, t, sol.usd); return c; }).filter((c) => c.past);
    if (keep.length) store.saveCoins(keep.map((c) => ({ mint: c.mint, sym: c.sym, name: c.name, dev: c.dev, born: Math.round(c.bornAt), first: c.firstAt, last: c.seenAt || t, stage: stage(c), guard: c.guard.state, why: c.guard.why, links: c.audit?.links, said: c.said, ...c.past })));
  }
  function watchCoins() { // every 5 s, so no two-minute crash slips through; saved twice a minute
    const t = now();
    for (const c of coins.values()) if (c.s.length && !c.lost) { const was = c.past?.rugged; c.past = follow(c.past, c.s, t, sol.usd); if (c.past?.rugged && !was) say('safety', 'rug', c, `${c.sym} crashed ${Math.round(c.past.worst2m)}% within 2 minutes`); }
    if (t - savedAt > 30_000) { savedAt = t; rememberCoins([...coins.values()]); }
  }

  function save() {
    store.set('seq', seq); store.set('book', book); store.set('count', count);
    store.set('open', open.filter((o) => o.book === 'balance').map((o) => ({ ...o, migrated: coins.get(o.mint)?.migrated ?? o.migrated })));
  }
  const quiet = (name, fn) => { let running = false; return async () => { if (running) return; running = true; try { await fn(); } catch (e) { status[name] = e.message; } finally { running = false; } }; };
  const status = {};

  // ---- what the screen shows
  const spark = (c, ms = 180_000, n = 48) => { const t = now(), out = []; let i = 0, p = null; for (let k = 0; k <= n; k++) { const at = t - ms + (k * ms) / n; while (i < c.s.length && c.s[i].t <= at) p = c.s[i++].p; if (p !== null) out.push(p); } return out; };
  const card = (c) => { const l = c.s.at(-1); return { mint: c.mint, sym: c.sym, name: c.name, icon: c.icon, age: now() - c.bornAt, migrated: c.migrated, mcap: l ? Math.round(l.p * 1e9 * sol.usd) : null, guard: c.guard.state, why: c.guard.why, fast: feed.fast(c.mint), stage: stage(c), progress: round(c.progress, 1) }; };
  const row = (c) => { const a = c.audit || {}; return { ...card(c), bornAt: c.bornAt, seenAt: c.seenAt, liquidity: a.liquidity ?? null, volume: a.volume5m ?? null, buys: a.buys5m ?? null, sells: a.sells5m ?? null, holders: a.holders ?? null, dev: a.chain ? a.devPct : null, top: a.topPct ?? null, links: a.links || {} }; };
  const trade = (o) => { const c = coins.get(o.mint); return { mint: o.mint, sym: o.sym, icon: c?.icon ?? o.icon, book: o.book, sol: round(o.sol, 3), plan: PLANS[o.planId].name, pct: round(worth(o), 1), entry: o.sim.entry, stop: stopPrice(o.sim), openedAt: o.sim.openedAt || o.sim.askedAt, maxMs: PLANS[o.planId].maxMs, line: c ? spark(c, Math.max(60_000, Math.min(300_000, now() - o.sim.askedAt + 40_000))) : [] }; };

  function sellingNow() {
    const s = seller.last?.second || seller.last?.first, e = earlyOf(store.early(), 'SELLER', stats);
    return { state: seller.active ? 'on' : seller.candidate ? 'practice' : seller.last ? 'learning' : 'collecting', coins: sellerCoins, need: SELL.firstCoins, last: s ? { coins: s.coins, sold: round(s.sold, 1), held: round(s.held, 1), clock: round(s.clock, 1) } : null, live: e.trades ? { coins: e.coins, sold: round(e.sold, 1), held: round(e.held, 1) } : null };
  }

  let slowAt = 0, slow = null, heavyAt = 0, outcomes = [], losses = null, recordAt = 0, records = {};
  function slowParts() { // the parts that only change when a trade or lesson finishes
    if (slow && now() - slowAt < 2500) return slow;
    slowAt = now();
    const n = store.count(), lessons = store.lessons(24), recent = store.trades(160);
    if (now() - heavyAt > 20_000) { heavyAt = now(); outcomes = store.outcomes(now() - 24 * 3600_000); losses = lossesOf(store.trades(1000)); sellerCoins = store.checkCount().coins; }
    if ((crew.size || buzz.on) && now() - recordAt > 60_000) { recordAt = now(); const rows = store.rows(8000), early = store.early(); records = Object.fromEntries([...crew.bots, ...buzz.info()].map((b) => [b.id, { ...recordOf(rows, b.id, stats), early: earlyOf(early, b.id, stats) }])); }
    const avg = (want) => { const s = stats(outcomes.filter((o) => Boolean(o.safe) === want).map((o) => ({ mint: o.mint, pct: PLAN_IDS.reduce((a, p) => a + o.y[p], 0) / PLAN_IDS.length }))); return { coins: s.coins, avg: round(s.avg, 1) }; };
    const flip = avg(true), live = champion ? proof(store.tradesOf('balance', champion.id), flip.avg) : null;
    const pr = stats(recent.filter((t) => t.book === 'practice')), bal = recent.filter((t) => t.book === 'balance');
    slow = {
      brain: {
        moments: n.n, coins: n.coins, first: LEARN.firstCoins, next: Math.max(LEARN.firstCoins, lastLessonCoins + LEARN.everyCoins), last: lastLessonCoins,
        refreshed: lastRefreshCoins, deciding: Boolean(student), lessons: lessons.map((l) => ({ at: l.at, coins: l.exams[0].coins, avg: round(l.exams[0].avg, 1), flip: round(l.exams[0].flip, 1), passed: Boolean(l.winner), first: l.exams[0].passed })).reverse(),
        matters: lessons[0]?.matters || [], ideas: (lessons[0]?.exams || []).filter((e) => e.kind === 'idea').map((e) => ({ name: e.name, author: e.author, coins: e.coins, avg: round(e.avg, 1), passed: e.passed })),
        candidate: candidate && { name: candidate.name, since: candidate.passedAt, need: LEARN.second.coins },
        champion: champion && { name: champion.name, kind: champion.kind, since: champion.crownedAt }, live: live && { coins: live.coins, avg: round(live.avg, 1), low: round(live.low, 1), need: live.need, proven: live.proven }
      },
      crew: [...crew.info(records), ...buzz.info(records)].map((b) => { const { brain, ...m } = minis[b.id] || {}; return { ...b, mind: minis[b.id] ? m : null }; }), grok: buzz.status(), memory: store.remembered(), losses, selling: sellingNow(), flip, refused: avg(false), practice: { trades: pr.trades, coins: pr.coins, avg: round(pr.avg, 1), won: round(pr.won, 0) },
      balance: { trades: bal.length, won: bal.filter((t) => t.pct > 0).length },
      recent: recent.slice(0, 120).map((t) => ({ id: t.id, book: t.book, sym: t.sym, icon: t.icon, mint: t.mint, plan: PLANS[t.plan].name, pct: round(t.pct, 1), pnl: round(t.pnl), why: t.why, by: t.bot, reason: REASONS[reasonOf(t)] || null, closed: t.closed, held: t.closed - t.opened }))
    };
    return slow;
  }

  function snapshot() {
    const t = now(), f = feed.status();
    const list = [...coins.values()].filter((c) => c.s.length);
    const active = list.filter((c) => c.guard.state === 'safe').map((c) => ({ c, v: flows(c.s, t - 60_000, t) })).sort((a, b) => b.v.buy + b.v.sell - a.v.buy - a.v.sell);
    return {
      t, killed: book.killed, strategy: strategy.version, sol: round(sol.usd), start, equity: round(equity(), 4), cash: round(book.cash, 4), curve: book.curve.slice(-240),
      practiceMoney: practiceBook() ? { v: round(practiceWorth(), 4), start: BOOK.practiceStart, curve: practice.curve.slice(-240) } : null,
      feed: { live: f.live, launches: f.launches, watching: f.watching, streaming: f.streaming, cycleMs: f.cycleMs, pollMs: f.pollMs, error: f.error || status.audits || null },
      health: { ...health, need: round(needed(health.v), 1), rest: health.dead ? Math.max(0, health.dead.coins + HEALTH.restCoins - store.count().coins) : 0 }, count: { ...count }, studying, problems: [...strategy.problems, ...crew.problems, ...ideaProblems],
      trials: ideas.map((i) => ({ id: i.id, name: i.name, author: i.author, ...(slowParts().brain.ideas.find((e) => e.name === i.name) || {}) })),
      fresh: list.sort((a, b) => b.bornAt - a.bornAt).slice(0, 12).map(card),
      tape: active.slice(0, 6).map(({ c, v }) => ({ ...card(c), buy: round(v.buy, 1), sell: round(v.sell, 1), move: round((c.s.at(-1).p / (priceAt(c.s, t - 180_000) ?? c.s[0].p) - 1) * 100, 1), line: spark(c) })),
      open: open.map(trade).sort((a, b) => a.book.localeCompare(b.book)), ...slowParts()
    };
  }

  function coinDetail(mint) {
    const c = coins.get(mint);
    return c ? { ...card(c), checks: c.guard.checks, reports: c.reports || {}, history: store.history({ mint: c.mint, dev: c.dev, name: c.name, links: c.audit?.links, first: Math.min(c.firstAt, c.bornAt) }), links: c.audit?.links || {}, line: spark(c, 600_000, 200), features: c.audit && c.s.length ? featuresOf(c, now(), sol.usd) : null } : null;
  }

  return {
    async start() {
      refreshIdeas();
      feed.start();
      for (const o of store.get('open', [])) { open.push(o); track(o.mint, { sym: o.sym, icon: o.icon }, o.migrated); o.sim.seen = now(); }
      timers.push(setInterval(quiet('board', boardCoins), 20_000), setInterval(watchHeld, 3000)); setTimeout(quiet('board', boardCoins), 3000);
      const a = quiet('audits', async () => { await audits(); status.audits = null; }), b = quiet('busy', busyCoins);
      a(); setTimeout(b, 1500);
      timers.push(setInterval(a, 2500), setInterval(b, 45_000), setInterval(makeRoom, 5000), setInterval(readTape, 1000), setInterval(watchCoins, 5000), setInterval(quiet('trends', () => buzz.tick()), 30_000), setInterval(() => maybeStudy(), 5000), setInterval(save, 10_000),
        setInterval(() => {
          const t = now(), held = open.map((o) => o.mint);
          const rest = [...coins.values()].filter((c) => c.guard.state === 'safe' && !held.includes(c.mint)).map((c) => [c.mint, flows(c.s, t - 30_000, t).n + c.moments.length * 5]).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
          feed.setHot([...held, ...rest]);
          if (book.day !== day(t)) Object.assign(book, { day: day(t), dayStart: equity() });
        }, 2000));
    },
    stop() { timers.forEach(clearInterval); feed.stop(); worker?.terminate(); rememberCoins([...coins.values()]); save(); },
    readTape, audits, watchHeld, watchCoins, relearn: () => maybeStudy(), // called by the tests
    board: () => [...coins.values()].filter((c) => c.s.length && c.sym !== '?').map(row), snapshot, coinDetail, events: (since) => events.filter((e) => e.id > since),
    kill(v) { if (v && !book.killed) book.killed = { at: now(), why: 'you switched it on' }; if (!v) { book.killed = null; book.peak = equity(); } save(); }, study: () => maybeStudy(true),
    report: () => ({ ...slowParts(), count, equity: equity(), strategy: strategy.version, crewProblems: crew.problems, champion, lessons: store.lessons(1)[0] || null, ideas, ideaProblems })
  };
}
