import { createBots } from './bots.js';

const $ = (id) => document.getElementById(id);
const WIN = '#f3cf5b', LOSS = '#a993ff';
const bots = createBots($('bots'), $('stage'));
const tone = (v) => (v > 0 ? 'win' : v < 0 ? 'loss' : '');
const signed = (v, d = 1) => (v === null || v === undefined ? '-' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`);
const pct = (v, d = 1) => (v === null || v === undefined ? '-' : `${signed(v, d)}%`);
const usd = (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sols = (v, d = 2) => `${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} SOL`;
const cap = (v) => (v === null || v === undefined ? '-' : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1000 ? `$${(v / 1000).toFixed(v < 1e4 ? 1 : 0)}K` : `$${Math.round(v)}`);
const ago = (ms) => (ms < 60e3 ? `${Math.max(0, Math.round(ms / 1000))}s` : ms < 3600e3 ? `${Math.round(ms / 60e3)}m` : ms < 86400e3 ? `${Math.round(ms / 3600e3)}h` : `${Math.round(ms / 86400e3)}d`);
const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
const SVG = 'http://www.w3.org/2000/svg';

function icon(node, c) {
  const key = c?.icon || c?.sym || '';
  if (node.dataset.k === key) return;
  node.dataset.k = key;
  node.style.backgroundImage = c?.icon ? `url("${encodeURI(c.icon)}")` : '';
  node.textContent = c?.icon ? '' : (c?.sym || '?')[0];
}
/** Keeps one element per key, so pictures and clicks survive updates. */
function list(box, items, key, make, update) {
  const old = new Map([...box.children].map((n) => [n.dataset.key, n]));
  items.forEach((it, i) => {
    const k = String(key(it));
    let n = old.get(k);
    if (n) old.delete(k); else { n = make(it); n.dataset.key = k; }
    update(n, it);
    if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
  });
  old.forEach((n) => n.remove());
}
function line(svg, v, { color, w = 600, h = 90, fill = false, extra = null }) {
  if (!v?.length) { svg.replaceChildren(); return; }
  if (v.length === 1) v = [v[0], v[0]];
  const all = extra ? [...v, extra] : v;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < hi * 0.004) { const m = (hi + lo) / 2; lo = m * 0.998; hi = m * 1.002; }
  const y = (p) => (h - ((p - lo) / (hi - lo)) * h).toFixed(1), d = v.map((p, i) => `${i ? 'L' : 'M'}${((i * w) / (v.length - 1)).toFixed(1)} ${y(p)}`).join('');
  const make = (path, a) => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', path); for (const k in a) p.setAttribute(k, a[k]); return p; };
  const out = [make(d, { fill: 'none', stroke: color, 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' })];
  if (fill) out.unshift(make(`${d}L${w} ${h}L0 ${h}Z`, { fill: color, opacity: 0.1 }));
  if (extra) out.push(make(`M0 ${y(extra)}L${w} ${y(extra)}`, { stroke: '#6fd3e6', 'stroke-width': 1.2, 'stroke-dasharray': '3 3', 'vector-effect': 'non-scaling-stroke' }));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.replaceChildren(...out);
}
const svgEl = () => document.createElementNS(SVG, 'svg');
const button = (cls, ...kids) => { const b = el('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => openCoin(b.dataset.mint)); return b; };

// ---- the whole state, about twice a second
let S = null;
function show(s) {
  S = s;
  text($('equity'), sols(s.equity));
  const moved = (id, v, start) => { const d = v - start, flat = Math.abs(d) < 0.0005; text($(id), flat ? `Worth ${usd(v * s.sol)}` : `${d > 0 ? '+' : '−'}${sols(Math.abs(d), 3)}, worth ${usd(v * s.sol)}`); $(id).className = `sub ${flat ? '' : tone(d)}`; };
  moved('change', s.equity, s.start);
  const p = s.practiceMoney;
  if (p) { text($('p-equity'), sols(p.v)); moved('p-change', p.v, p.start); }
  const own = s.balance.trades || !p, { v, start, curve } = own ? { v: s.equity, start: s.start, curve: s.curve } : p; // the line follows practice until the balance has traded
  line($('curve'), [...curve.map((c) => c[1]), v], { color: v - start < -0.0005 ? LOSS : WIN, h: 90, fill: true });
  const b = s.brain;
  text($('standing'), s.killed ? `Buying is stopped: ${s.killed.why}. Grokbot keeps selling, watching and learning.`
    : s.problems.length ? `Needs fixing: ${s.problems[0]}`
    : !b.champion ? 'The balance waits until a strategy passes two exams on coins it has never seen. Practice trades run meanwhile.'
      : `${b.champion.name} is trading. Live: ${b.live.coins ? `${pct(b.live.avg)} a coin over ${b.live.coins} of ${b.live.need} coins, ${b.live.proven ? 'proven' : 'not proven yet'}` : 'no finished trades yet'}.`);
  fact('f-practice', s.practice); fact('f-flip', s.flip); fact('f-refused', s.refused);

  const h = s.health, hb = $('health');
  if (h) {
    text(hb.querySelector('b'), h.dead ? 'Dead' : `${h.v}%`); bots.die(Boolean(h.dead));
    text(hb.querySelector('span'), h.life > 1 ? `Life ${h.life}` : 'Health');
    text(hb.querySelector('small'), h.dead ? (h.rest ? `Comes back after studying ${h.rest} more ${h.rest === 1 ? 'coin' : 'coins'}` : 'Comes back after this lesson') : h.need ? `Only buys when it expects over ${h.need}% profit` : 'Buys when it expects a profit'); hb.querySelector('i i').style.transform = `scaleX(${h.v / 100})`; hb.setAttribute('aria-valuenow', h.v); hb.dataset.low = h.v <= 25;
    hb.title = `Every 10% won adds 1, every 10% lost takes 1, and each trade counts for at least 1. ${h.won} won and ${h.lost} lost since ${new Date(h.since).toLocaleString()}, practice included. The lower it gets, the more profit Grokbot must expect before a practice buy. At 0 it dies and stops buying until it has studied more coins.`;
    if (drawn !== null && drawn !== h.v) { const n = el('em', h.v > drawn ? 'win' : 'loss', `${h.v > drawn ? '+' : '\u2212'}${Math.abs(h.v - drawn)}%`); hb.append(n); n.addEventListener('animationend', () => n.remove()); }
    drawn = h.v;
  }

  const f = s.feed;
  $('feed').classList.toggle('on', f.live);
  text($('feed').lastElementChild, f.live ? `${f.watching} coins, each read every ${((f.cycleMs || 1000) / 1000).toFixed(1)} s, ${f.streaming} streamed live` : `No live prices${f.error ? `: ${f.error}` : ''}`);
  $('kill').setAttribute('aria-pressed', Boolean(s.killed)); text($('kill'), s.killed ? 'Allow buying' : 'Stop buying');
  seats(s.crew); drawCrew();

  text($('n-scout'), `${s.count.seen.toLocaleString()} found`);
  list($('tiles'), s.fresh.slice(0, 9), (c) => c.mint, () => button('tile', el('span', 'coin'), el('strong'), el('span')), (n, c) => {
    n.dataset.mint = c.mint; n.classList.toggle('unsafe', c.guard === 'unsafe'); n.title = `${c.name || c.sym}: ${c.why}`;
    icon(n.children[0], c); text(n.children[1], c.sym); text(n.children[2], `${cap(c.mcap)}, ${ago(c.age)} old`);
  });
  text($('n-guard'), `${s.count.refused.toLocaleString()} of ${s.count.checked.toLocaleString()} refused`);

  text($('n-tape'), `${b.moments.toLocaleString()} moments`);
  list($('charts'), s.tape.slice(0, 4), (c) => c.mint, () => button('chart', el('strong'), el('em'), svgEl(), el('span', 'flow', el('i'))), (n, c) => {
    n.dataset.mint = c.mint; text(n.children[0], c.sym); text(n.children[1], pct(c.move)); n.children[1].className = tone(c.move);
    line(n.children[2], c.line, { color: c.move < 0 ? LOSS : WIN, w: 160, h: 40 });
    n.children[3].firstChild.style.transform = `scaleX(${c.buy + c.sell ? c.buy / (c.buy + c.sell) : 0.5})`; n.title = `Last minute: ${c.buy} SOL bought, ${c.sell} SOL sold`;
  });

  bots.study(s.studying);
  text($('n-brain'), s.studying ? 'Studying' : `${b.coins.toLocaleString()} coins studied`);
  $('bar').style.transform = `scaleX(${Math.max(0, Math.min(1, (b.coins - b.last) / (b.next - b.last)))})`;
  const newest = b.lessons.at(-1);
  text($('b-note'), !newest ? `First lesson at ${b.first} coins` : `${b.candidate ? `${b.candidate.name} is facing the second exam. Last first exam` : newest.first || newest.passed ? 'Passed the last exam' : 'Failed the last exam'}: ${newest.coins ? `${pct(newest.avg)} a coin, coin flip ${pct(newest.flip)}` : 'found nothing worth buying'}. Next exam at ${b.next} coins.`); $('b-note').title = 'It relearns every 10 coins and only makes a practice buy when it expects a profit after fees.';
  const big = Math.max(5, ...b.lessons.map((l) => Math.abs(l.avg)));
  list($('exams'), b.lessons, (l) => l.at, () => el('i'), (n, l) => {
    const h = Math.max(2, (Math.abs(l.avg) / big) * 21); n.title = `${new Date(l.at).toLocaleString()}: ${pct(l.avg)} on ${l.coins} unseen coins`;
    n.style.setProperty('--c', l.avg > 0 ? WIN : LOSS); n.style.setProperty('--h', `${h}px`); n.style.setProperty('--t', `${l.avg > 0 ? 22 - h : 23}px`); n.style.opacity = l.passed ? 1 : 0.55;
  });
  list($('matters'), b.matters.slice(0, 3), (m) => m.f, () => el('li', '', el('span'), el('i')), (n, m) => { text(n.children[0], NAMES[m.f] || (m.f.startsWith('bot:') ? `${S.crew.find((c) => c.id === m.f.slice(4))?.name || m.f.slice(4)}'s score` : m.f)); n.children[1].style.transform = `scaleX(${m.share / b.matters[0].share})`; });

  list($('trials'), s.trials.slice(0, 3), (i) => i.id, () => el('li', '', el('span'), el('small')), (n, i) => { text(n.children[0], i.name); text(n.children[1], i.coins ? `${pct(i.avg)}, ${i.coins} coins` : `Idea by ${i.author}`); });

  const real = s.open.filter((o) => o.book === 'balance').length;
  text($('n-trader'), s.open.length ? `${real} held, ${s.open.length - real} practice` : '');
  if (!s.open.length) { if (!$('holding').querySelector('.empty')) $('holding').replaceChildren(el('p', 'empty', 'Holding nothing. Waiting for a coin worth buying.')); }
  else list($('holding'), s.open, (o) => o.mint, () => button('held', el('span', 'coin'), el('div', '', el('strong'), el('small')), svgEl(), el('em')), (n, o) => {
    n.dataset.mint = o.mint; icon(n.children[0], o); text(n.children[1].children[0], o.sym);
    text(n.children[1].children[1], `${o.book === 'practice' ? 'Practice' : sols(o.sol)}, ${o.plan}`);
    line(n.children[2], o.line, { color: o.pct < 0 ? LOSS : WIN, w: 76, h: 28, extra: o.stop }); text(n.children[3], o.entry ? pct(o.pct) : 'Buying'); n.children[3].className = o.entry ? tone(o.pct) : '';
  });

  const won = s.recent.filter((t) => t.pct > 0).length;
  text($('n-closer'), s.recent.length ? `${won} of last ${s.recent.length} won` : '');
  if (s.recent[0]) lastSale(s.recent[0]);
  list($('squares'), [...s.recent].reverse(), (t) => t.id, () => el('i'), (n, t) => { n.className = t.book; n.title = `${t.sym} ${pct(t.pct)}${t.book === 'practice' ? ', practice' : ''}`; n.style.setProperty('--c', t.pct > 0 ? WIN : LOSS); n.style.setProperty('--o', Math.min(1, 0.45 + Math.abs(t.pct) / 50)); });
}
// ---- the Bots screen: does each bot's opinion match what happened?
const STATE = { helps: 'Helps', backwards: 'Works backwards', unclear: 'No clear difference yet', same: 'Always says the same', early: 'Too early to tell' };
function makeBot(c) {
  const n = el('article', 'bot', el('div', 'bothead', el('span', 'mini'), el('div', '', el('h3', '', c.name), el('p', '', c.does)), el('strong', 'state')), el('ul', 'said'), el('p', 'mind'), el('p', 'note'));
  n.dataset.bot = c.id; return n;
}
function drawCrew() {
  if (view !== 'crew' || !S) return;
  const m = S.memory, mem = [['Coins remembered', m.seen], ['Creators', m.creators], ['Creators seen again', m.repeatCreators], ['Crashed in 2 minutes', m.rugs]];
  list($('memory'), mem, (v) => v[0], (v) => el('div', '', el('dt', '', v[0]), el('dd')), (n, v) => text(n.lastChild, v[1].toLocaleString('en-US')));
  const g = S.grok, GROK = { nokey: '', stopped: `Stopped: ${g?.error}.`, spent: 'Today\u2019s budget is used up. It starts again at midnight UTC.' };
  const Q = S.selling;
  if (Q) {
    const now = { collecting: `Watching how coins move after a buy: ${Q.coins} of ${Q.need} coins. After that it is tested at the next exam.`, learning: 'Not good enough yet, so trades still follow their normal selling plan. It tries again at the next exam.', practice: 'Passed its first exam. Practice trades can now be sold early while it is tested on new coins.', on: 'Passed both exams. It can now sell early.' }[Q.state];
    text($('sellline'), `${now}${Q.last ? ` Last test: ${pct(Q.last.sold)} a coin selling its way, ${pct(Q.last.held)} holding (${Q.last.coins} coins).` : ''}${Q.live ? ` Real early sales: ${pct(Q.live.sold)}, ${pct(Q.live.held)} if held (${Q.live.coins} coins).` : ''} Stop-losses always work.`);
  }
  const L = S.losses;
  if (L) {
    text($('feeline'), L.trades ? `Before fees and slippage: ${pct(L.before)} a coin. After them: ${pct(L.after)}. ${L.lost} of ${L.trades} trades lost.` : 'No finished trades yet.');
    list($('reasons'), L.reasons, (x) => x.id, () => el('li', '', el('b'), el('i', '', el('i')), el('span'), el('em')), (n, x) => { text(n.children[0], x.text); const i = n.children[1].firstChild; i.className = 'down'; i.style.transform = `scaleX(${x.share})`; text(n.children[2], `${Math.round(x.share * 100)}%`); n.children[2].title = 'Share of everything lost'; text(n.children[3], `${x.trades} trade${x.trades === 1 ? '' : 's'}`); });
  }
  const sc = g?.scout, from = !sc ? (g?.on ? '' : 'Waiting for Grokbot\u2019s first results from X.') : sc.at ? `Grokbot searched X ${ago(Date.now() - sc.at)} ago${sc.old ? ', too old to use' : ''}. ` : `${sc.error || 'Asking Grokbot'}. `;
  if (g) text($('grokline'), `${from}${GROK[g.state] ?? (g.error ? `Last call failed: ${g.error}` : g.pulseAt ? `Checked ${ago(Date.now() - g.pulseAt)} ago.` : 'Checking soon.')}${g.on ? ` $${g.usd.toFixed(2)} of $${g.maxUsd.toFixed(2)} used today.` : ''}`);
  list($('topics'), g?.topics || [], (x) => x.name, () => el('li', '', el('b'), el('em'), el('span')), (n, x) => { text(n.children[0], x.name); text(n.children[1], x.stage); n.children[1].dataset.s = x.stage; text(n.children[2], x.why); });
  for (const c of S.crew) {
    const n = document.querySelector(`[data-bot="${c.id}"]`), r = c.record; if (!n) continue;
    const v = r?.verdicts || [], h = r?.helps || { state: 'early' }, big = Math.max(20, ...v.map((x) => Math.abs(x.avg)));
    const st = n.querySelector('.state'); text(st, STATE[h.state]); st.dataset.s = h.state;
    st.title = h.best ? `${h.best} coins did ${signed(h.gap)} points ${h.gap >= 0 ? 'better' : 'worse'} than ${h.worst} coins, give or take ${h.wide.toFixed(1)}.` : 'Needs two different verdicts with 20 coins each.';
    list(n.querySelector('.said'), v, (x) => x.verdict, () => el('li', '', el('b'), el('i', '', el('i')), el('span'), el('em')), (row2, x) => {
      const word = x.verdict.replaceAll('_', ' ').toLowerCase(), [b, bar, val, k] = row2.children;
      text(b, word[0].toUpperCase() + word.slice(1)); bar.firstChild.style.transform = `scaleX(${Math.abs(x.avg) / big})`; bar.firstChild.className = x.avg >= 0 ? 'up' : 'down';
      text(val, pct(x.avg)); val.className = x.avg >= 0 ? 'win' : 'loss'; text(k, `${x.coins} coin${x.coins === 1 ? '' : 's'}`);
    });
    const M = c.mind, mind = n.querySelector('.mind'); mind.dataset.vote = Boolean(M?.vote);
    text(mind, c.id === 'EXIT' ? 'Brain: learns when to sell. See Learning when to sell.' : !M ? 'Brain: starts at the next lesson.' : M.need ? `Brain: watching, ${M.coins} of ${M.need} coins.`
      : `Brain: ${M.vote ? 'has a vote on practice buys' : 'no vote yet'}. On coins it had never seen, the ones it liked made ${pct(M.liked)} and the rest ${pct(M.disliked)}.`);
    const e = r?.early, parts = [c.grok && !v.length ? 'Uses what Grokbot finds on X. No finished coins yet.' : v.length ? null : 'No finished coins yet.', c.vetoes ? `Said no to a buy ${c.vetoes} time${c.vetoes === 1 ? '' : 's'}.` : null,
      e?.trades ? `Selling early made ${pct(e.sold)} a coin, holding ${pct(e.held)} (${e.coins} coins).` : null, c.notes ? `${c.notes} notes in memory.` : null, c.errors ? `${c.errors} error${c.errors === 1 ? '' : 's'}: ${c.lastError}` : null];
    text(n.querySelector('.note'), parts.filter(Boolean).join(' '));
  }
}

let seated = null, drawn = null;
function seats(crew) {
  const key = JSON.stringify(crew.map((c) => [c.id, c.job, c.color]));
  crew.forEach((c) => { const n = document.querySelector(`[data-mini="${c.id}"]`); if (n) n.title = `${c.name}: ${c.does}${c.record?.early?.trades ? ` Early sales: ${pct(c.record.early.sold)} a coin, ${pct(c.record.early.held)} if held (${c.record.early.coins} coins).` : ''}${c.last ? ` Last: ${c.last.sym} ${c.last.score}/10, ${c.last.verdict}.` : ''}${c.lastError ? ` Error: ${c.lastError}` : ''}`; });
  if (key === seated) return;
  seated = key;
  $('crewnote').hidden = crew.length > 0;
  const list = [];
  document.querySelectorAll('.seat').forEach((seat) => seat.replaceChildren(...crew.filter((c) => c.job === seat.dataset.job).map((c) => { const el2 = el('span', 'mini'); el2.dataset.mini = c.id; el2.setAttribute('role', 'img'); el2.setAttribute('aria-label', c.name); list.push({ id: c.id, job: c.job, color: c.color, el: el2 }); return el2; })));
  $('cards').replaceChildren(...crew.map((c) => { const n = makeBot(c); list.push({ id: `${c.id}-card`, job: c.job, color: c.color, el: n.querySelector('.mini') }); return n; }));
  bots.seat(list);
}
const NAMES = { age: 'Coin age', mcap: 'Market cap', ret10: 'Move in 10 s', ret30: 'Move in 30 s', ret60: 'Move in 1 min', ret180: 'Move in 3 min', fromHigh: 'Drop from its high', fromLow: 'Rise from its low', buy30: 'SOL bought, 30 s', sell30: 'SOL sold, 30 s', buyShare30: 'Share of buying, 30 s', buyShare120: 'Share of buying, 2 min', active30: 'Busy seconds', speedUp: 'Volume speeding up', bigTrade: 'Biggest trade', wobble: 'Price wobble', liquidity: 'SOL in the pool', migrated: 'Has migrated', topPct: 'Top holders', devPct: 'Creator holds', holders: 'Number of holders', botPct: 'Bots hold', devMints: 'Coins by this creator', devRate: 'Creator success rate' };
function fact(id, v) {
  const n = v.coins, box = $(id);
  if (box.dataset.k === `${n}:${v.avg}`) return;
  box.dataset.k = `${n}:${v.avg}`; box.className = n ? tone(v.avg) : '';
  box.replaceChildren(n ? pct(v.avg) : '-', el('small', '', `a coin, ${n} coins`));
}
function lastSale(t) { icon($('c-icon'), t); text($('c-sym'), t.sym); text($('c-why'), `${t.book === 'practice' ? 'Practice, ' : ''}${{ stop: 'hit the stop', target: 'reached the target', trail: 'fell from its high', time: 'time was up', bot: t.by === 'SELLER' ? 'no longer looked worth holding' : 'a mini bot said sell' }[t.why]} after ${ago(t.held)}${t.reason ? `. ${t.reason}` : ''}`); $('c-why').title = $('c-why').textContent; text($('c-pct'), pct(t.pct)); $('c-pct').className = tone(t.pct); }

// ---- things that just happened
const byMint = (box, mint) => [...$(box).children].find((n) => n.dataset.mint === mint) || $(box).firstElementChild || $(box);
let talkUntil = 0, guardAt = 0, tapeAt = 0;
function happened(e, live = true) {
  if (e.kind !== 'filled') { const row = el('li', '', el('time', '', new Date(e.t).toLocaleTimeString('en-GB')), el('span', '', e.text)); row.title = e.text; $('log').prepend(row); while ($('log').children.length > 40) $('log').lastChild.remove(); }
  if (e.checks && (!live || Date.now() - guardAt > 900)) {
    guardAt = Date.now(); icon($('g-icon'), e); text($('g-sym'), e.sym); text($('g-why'), e.text.replace(/^.*? (passes|refused: )/, (m, w) => (w === 'passes' ? 'passes' : ''))); text($('g-state'), e.kind === 'safe' ? 'Safe' : 'Refused'); $('g-state').className = e.kind === 'safe' ? 'win' : 'loss';
    list($('switches'), e.checks, (c) => c[0], () => el('li', '', el('i'), el('span')), (n, c) => { n.className = c[1] ? 'on' : 'off'; text(n.children[1], c[0]); });
  } else if (e.checks) return;
  if (!live) return;
  const big = ['buy', 'sell', 'lesson', 'demote', 'migrate', 'kill', 'died', 'reborn'].includes(e.kind);
  if (big || Date.now() > talkUntil) { text($('speech'), e.text); talkUntil = Date.now() + (big ? 3200 : 1500); }
  const base = { job: e.job, icon: e.icon, sym: e.sym, urgent: big };
  if (e.kind === 'new' || e.kind === 'migrate') bots.act({ ...base, target: () => byMint('tiles', e.mint), carry: 'in', label: e.kind === 'migrate' ? 'Migrated' : e.sym });
  else if (e.kind === 'rug') bots.act({ ...base, target: () => byMint('tiles', e.mint), carry: 'in', label: 'Crashed', tone: LOSS });
  else if (e.job === 'safety') bots.act({ ...base, target: () => $('g-icon'), carry: 'out', label: e.kind === 'safe' ? 'Safe' : 'Refused', tone: e.kind === 'safe' ? undefined : LOSS });
  else if (e.kind === 'read') { if (Date.now() - tapeAt < 700) return; tapeAt = Date.now(); bots.act({ ...base, target: () => byMint('charts', e.mint), carry: 'in', label: `${Math.round(e.v * 100)}% buying` }); }
  else if (e.kind === 'buy') bots.act({ ...base, target: () => byMint('holding', e.mint), carry: 'out', label: e.book === 'practice' ? 'Practice' : sols(e.sol) });
  else if (e.kind === 'sell') { bots.act({ ...base, target: () => $('c-icon'), carry: 'out', label: pct(e.pct), tone: e.pct > 0 ? WIN : LOSS }); bots.feel(e.pct); }
  else if (e.job === 'learn') bots.act({ ...base, target: () => $('b-note') });
}

// ---- one coin up close
let detail = null;
async function openCoin(mint) {
  const res = await fetch(`/api/coin/${mint}`).catch(() => null);
  if (!res?.ok) { text($('speech'), 'Grokbot has stopped watching that coin.'); talkUntil = Date.now() + 2500; return; }
  const c = await res.json();
  detail = mint;
  icon($('d-icon'), c); text($('d-sym'), c.sym); text($('d-name'), `${c.name || 'No name'}, ${ago(c.age)} old, ${c.migrated ? 'migrated' : 'not migrated yet'}`); text($('d-mcap'), cap(c.mcap));
  line($('d-line'), c.line, { color: c.line.at(-1) < c.line[0] ? LOSS : WIN, h: 180, fill: true });
  text($('d-span'), 'Price over the last 10 minutes, or since Grokbot found it');
  $('d-checks').replaceChildren(...(c.checks.length ? c.checks.map((k) => el('li', '', el('b', k.ok ? '' : 'loss', k.id), el('span', k.ok ? 'note' : '', k.detail))) : [el('li', 'note', c.why)]));
  $('d-reports').replaceChildren(...Object.entries(c.reports).map(([id, k]) => el('li', '', el('b', '', S.crew.find((b) => b.id === id)?.name || id), el('span', 'note', `${k.score}/10 ${k.verdict.replaceAll('_', ' ')}. ${k.evidence.join('. ')} `, ...(id === 'BUZZ' ? k.details.links || [] : []).map((u, i) => { const a = el('a', '', `Source ${i + 1} `); a.href = u; a.target = '_blank'; a.rel = 'noreferrer noopener'; return a; })))));
  const past = c.history?.creator, known2 = past?.seen ? `${past.seen} earlier coin${past.seen === 1 ? '' : 's'} seen, ${past.rugs} crashed, ${past.migrated} migrated` : 'no earlier coins seen yet';
  $('d-reports').prepend(el('li', '', el('b', past?.rugs ? 'loss' : '', 'Creator past'), el('span', 'note', known2)));
  $('d-link').href = `https://pump.fun/coin/${encodeURIComponent(mint)}`;
  if (!$('coin').open) $('coin').showModal();
}
$('coin').addEventListener('click', (e) => { if (e.target === $('coin')) $('coin').close(); });
$('coin').addEventListener('close', () => { detail = null; });
setInterval(() => { if (detail) openCoin(detail); }, 2000);

$('kill').addEventListener('click', async () => { await fetch(`/api/kill?on=${S?.killed ? 0 : 1}`, { method: 'POST' }); });

// ---- the board: New Pairs, Final Stretch, Migrated
let coins = [], view = 'desk';
const cols = [...document.querySelectorAll('.col')].map((box) => {
  const [search, safe] = [box.querySelector('[type=search]'), box.querySelector('[type=checkbox]')], [sort, size] = box.querySelectorAll('select'), key = `board-${box.dataset.stage}`;
  try { const v = JSON.parse(localStorage.getItem(key)); if (v) { search.value = v.search; sort.value = v.sort; size.value = v.size; safe.checked = v.safe; if (!sort.value) sort.selectedIndex = 0; } } catch { /* first visit */ }
  const c = { box, stage: box.dataset.stage, search, sort, size, safe, rows: box.querySelector('.rows'), order: [] };
  box.querySelector('.chead').addEventListener('input', () => { localStorage.setItem(key, JSON.stringify({ search: search.value, sort: sort.value, size: size.value, safe: safe.checked })); c.order = []; drawBoard(); });
  return c;
});
const SORT = { newest: (a, b) => b.bornAt - a.bornAt, progress: (a, b) => b.progress - a.progress, volume: (a, b) => (b.volume ?? -1) - (a.volume ?? -1), mcap: (a, b) => (b.mcap ?? -1) - (a.mcap ?? -1), holders: (a, b) => (b.holders ?? -1) - (a.holders ?? -1) };
const known = (v, f = String) => (v === null || v === undefined ? '?' : f(v));
function makeRow() {
  const open = el('button', 'open', el('span', 'coin'), el('span', 'who', el('strong'), el('span')), el('span', 'worth', el('strong'), el('span'))); open.type = 'button';
  const copy = el('button', 'copy'); copy.type = 'button';
  const n = el('article', 'row', open, el('i', 'bond', el('i')), el('p', 'facts'), el('p', 'more', copy, el('span', 'links')));
  open.addEventListener('click', () => openCoin(n.dataset.key));
  copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(n.dataset.key); text(copy, 'Copied'); } catch { text(copy, 'Could not copy'); } setTimeout(() => text(copy, copy.dataset.short), 1200); });
  return n;
}
function fillRow(n, c) {
  const [open, bond, facts, more] = n.children, [pic, who, worth] = open.children, copy = more.firstChild, stale = Date.now() - c.seenAt > 15_000;
  n.classList.toggle('unsafe', c.guard === 'unsafe'); n.classList.toggle('stale', stale);
  icon(pic, c); text(who.children[0], c.sym); text(who.children[1], stale ? 'Price is old' : c.name); text(worth.children[0], cap(c.mcap)); text(worth.children[1], `${ago(Date.now() - c.bornAt)} old`);
  bond.hidden = c.stage === 'migrated'; bond.title = `${c.progress ?? 0}% of the way to migrating`; bond.firstChild.style.transform = `scaleX(${(c.progress ?? 0) / 100})`;
  const parts = [['Vol 5m', known(c.volume, cap)], ['Pool', known(c.liquidity, cap)], ['Holders', known(c.holders)], ['Buys', known(c.buys)], ['Sells', known(c.sells)], ['Top 10', known(c.top, (v) => `${v.toFixed(0)}%`)], ['Creator', known(c.dev, (v) => `${v.toFixed(0)}%`)]];
  if (c.stage === 'stretch') parts.unshift(['Bonding', `${c.progress.toFixed(0)}%`]);
  if (facts.children.length !== parts.length) facts.replaceChildren(...parts.map(() => el('span', '', el('b'), '')));
  parts.forEach(([k, v], i) => { const f = facts.children[i]; text(f.firstChild, v); if (f.lastChild.data !== ` ${k}`) f.lastChild.data = ` ${k}`; });
  if (!copy.dataset.short) { copy.dataset.short = `${c.mint.slice(0, 4)}…${c.mint.slice(-4)}`; copy.title = 'Copy the contract address'; text(copy, copy.dataset.short); }
  const links = Object.entries({ X: c.links.x, Website: c.links.web, Telegram: c.links.telegram, DexScreener: `https://dexscreener.com/solana/${c.mint}`, Solscan: `https://solscan.io/token/${c.mint}` }).filter(([, v]) => v), key = links.join();
  if (more.lastChild.dataset.k !== key) { more.lastChild.dataset.k = key; more.lastChild.replaceChildren(...links.map(([k, v]) => { const a = el('a', '', k); a.href = v; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; return a; })); }
  let badge = n.querySelector('.badge'); if (!badge) { badge = el('span', 'badge'); more.append(badge); }
  text(badge, { safe: 'Safe', unsafe: 'Unsafe', waiting: 'Checking' }[c.guard]); badge.title = c.why; badge.dataset.s = c.guard;
}
function drawBoard() {
  if (view !== 'board') return;
  for (const c of cols) {
    const all = coins.filter((k) => k.stage === c.stage), q = c.search.value.trim().toLowerCase();
    let list2 = all.filter((k) => (!q || k.sym.toLowerCase().includes(q) || k.name.toLowerCase().includes(q) || k.mint.toLowerCase().includes(q)) && (k.mcap ?? 0) >= Number(c.size.value) && (!c.safe.checked || k.guard === 'safe')).sort(SORT[c.sort.value]);
    if (c.rows.matches(':hover') || c.rows.contains(document.activeElement)) { const at = new Map(c.order.map((m, i) => [m, i])); list2 = list2.filter((k) => at.has(k.mint)).sort((a, b) => at.get(a.mint) - at.get(b.mint)); } // nothing jumps while you are aiming at it
    else c.order = list2.map((k) => k.mint);
    text(c.box.querySelector('.chead b'), String(all.length));
    if (!list2.length) { if (!c.rows.querySelector('.empty')) c.rows.replaceChildren(el('p', 'empty', '')); text(c.rows.firstChild, all.length ? 'No coin matches your filters.' : 'No coins here right now.'); } else { c.rows.querySelector('.empty')?.remove(); list(c.rows, list2, (k) => k.mint, makeRow, fillRow); }
  }
}
const VIEWS = ['desk', 'board', 'crew'];
function setView(v) { view = v; for (const k of VIEWS) { $(k).hidden = k !== v; $(`t-${k}`).setAttribute('aria-selected', k === v); $(`t-${k}`).tabIndex = k === v ? 0 : -1; } document.body.dataset.view = v; localStorage.setItem('view', v); drawBoard(); drawCrew(); }
for (const k of VIEWS) $(`t-${k}`).addEventListener('click', () => setView(k));
document.querySelector('.tabs').addEventListener('keydown', (e) => { if (!e.key.startsWith('Arrow')) return; const v = VIEWS[(VIEWS.indexOf(view) + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 2 : 1)) % 3]; setView(v); $(`t-${v}`).focus(); });
setView(VIEWS.includes(localStorage.getItem('view')) ? localStorage.getItem('view') : 'desk');

const source = new EventSource('/api/live');
source.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.past) { $('log').replaceChildren(); d.past.forEach((e) => happened(e, false)); }
  if (d.state) show(d.state);
  if (d.board) { coins = d.board; drawBoard(); }
  d.events.forEach((e) => happened(e));
};
source.onerror = () => { $('feed').classList.remove('on'); text($('feed').lastElementChild, 'Grokbot is not running. Start it with npm start.'); };
