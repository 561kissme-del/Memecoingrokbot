import { COLORS, createBots } from './bots.js';

const $ = (id) => document.getElementById(id);
const WIN = '#f3cf5b', LOSS = '#a993ff';
const bots = createBots($('bots'), $('stage'), Object.fromEntries([...document.querySelectorAll('.mini')].map((el) => [el.dataset.bot, el])));
const tone = (v) => (v > 0 ? 'win' : v < 0 ? 'loss' : '');
const signed = (v, d = 1) => (v === null || v === undefined ? '-' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`);
const pct = (v, d = 1) => (v === null || v === undefined ? '-' : `${signed(v, d)}%`);
const usd = (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cap = (v) => (v === null ? '-' : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1000 ? `$${(v / 1000).toFixed(v < 1e4 ? 1 : 0)}K` : `$${v}`);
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
  text($('equity'), usd(s.equity));
  const diff = s.equity - s.start;
  text($('change'), Math.abs(diff) < 0.005 ? `Started with ${usd(s.start)}` : `${diff > 0 ? '+' : '−'}${usd(Math.abs(diff))} since the start`);
  $('change').className = `sub ${Math.abs(diff) < 0.005 ? '' : tone(diff)}`;
  line($('curve'), [...s.curve.map((c) => c[1]), s.equity], { color: diff < -0.005 ? LOSS : WIN, h: 90, fill: true });
  const b = s.brain;
  text($('standing'), s.paused ? 'Buying is paused. Grokbot keeps watching and learning.'
    : !b.champion ? 'The balance waits until a strategy proves itself on coins it has never seen. Practice trades run meanwhile.'
      : `${b.champion.name} is trading. Live: ${b.live.coins ? `${pct(b.live.avg)} a coin over ${b.live.coins} of ${b.live.need} coins, ${b.live.proven ? 'proven' : 'not proven yet'}` : 'no finished trades yet'}.`);
  fact('f-practice', s.practice); fact('f-flip', s.flip); fact('f-refused', s.refused);

  const f = s.feed;
  $('feed').classList.toggle('on', f.live);
  text($('feed').lastElementChild, f.live ? `${f.watching} coins, each read every ${((f.cycleMs || 1000) / 1000).toFixed(1)} s, ${f.streaming} streamed live` : `No live prices${f.error ? `: ${f.error}` : ''}`);
  $('pause').setAttribute('aria-pressed', s.paused); text($('pause'), s.paused ? 'Resume buying' : 'Pause buying');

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
  text($('b-note'), !newest ? `First lesson at ${b.first} coins` : `${newest.passed ? 'Passed' : 'Failed'} the last exam: ${newest.coins ? `${pct(newest.avg)} a coin, coin flip ${pct(newest.flip)}` : 'found nothing worth buying'}. Next at ${b.next} coins.`);
  const big = Math.max(5, ...b.lessons.map((l) => Math.abs(l.avg)));
  list($('exams'), b.lessons, (l) => l.at, () => el('i'), (n, l) => {
    const h = Math.max(2, (Math.abs(l.avg) / big) * 21); n.title = `${new Date(l.at).toLocaleString()}: ${pct(l.avg)} on ${l.coins} unseen coins`;
    n.style.setProperty('--c', l.avg > 0 ? WIN : LOSS); n.style.setProperty('--h', `${h}px`); n.style.setProperty('--t', `${l.avg > 0 ? 22 - h : 23}px`); n.style.opacity = l.passed ? 1 : 0.55;
  });
  list($('matters'), b.matters.slice(0, 3), (m) => m.f, () => el('li', '', el('span'), el('i')), (n, m) => { text(n.children[0], NAMES[m.f] || m.f); n.children[1].style.transform = `scaleX(${m.share / b.matters[0].share})`; });

  list($('trials'), s.trials.slice(0, 3), (i) => i.id, () => el('li', '', el('span'), el('small')), (n, i) => { text(n.children[0], i.name); text(n.children[1], i.coins ? `${pct(i.avg)}, ${i.coins} coins` : `Idea by ${i.author}`); });

  const real = s.open.filter((o) => o.book === 'balance').length;
  text($('n-trader'), s.open.length ? `${real} held, ${s.open.length - real} practice` : '');
  if (!s.open.length) { if (!$('holding').querySelector('.empty')) $('holding').replaceChildren(el('p', 'empty', 'Holding nothing. Waiting for a coin worth buying.')); }
  else list($('holding'), s.open, (o) => o.mint, () => button('held', el('span', 'coin'), el('div', '', el('strong'), el('small')), svgEl(), el('em')), (n, o) => {
    n.dataset.mint = o.mint; icon(n.children[0], o); text(n.children[1].children[0], o.sym);
    text(n.children[1].children[1], `${o.book === 'practice' ? 'Practice' : usd(o.usd)}, ${o.plan}`);
    line(n.children[2], o.line, { color: o.pct < 0 ? LOSS : WIN, w: 76, h: 28, extra: o.stop }); text(n.children[3], o.entry ? pct(o.pct) : 'Buying'); n.children[3].className = o.entry ? tone(o.pct) : '';
  });

  const won = s.recent.filter((t) => t.pct > 0).length;
  text($('n-closer'), s.recent.length ? `${won} of last ${s.recent.length} won` : '');
  if (s.recent[0]) lastSale(s.recent[0]);
  list($('squares'), [...s.recent].reverse(), (t) => t.id, () => el('i'), (n, t) => { n.className = t.book; n.title = `${t.sym} ${pct(t.pct)}${t.book === 'practice' ? ', practice' : ''}`; n.style.setProperty('--c', t.pct > 0 ? WIN : LOSS); n.style.setProperty('--o', Math.min(1, 0.45 + Math.abs(t.pct) / 50)); });
}
const NAMES = { age: 'Coin age', mcap: 'Market cap', ret10: 'Move in 10 s', ret30: 'Move in 30 s', ret60: 'Move in 1 min', ret180: 'Move in 3 min', fromHigh: 'Drop from its high', fromLow: 'Rise from its low', buy30: 'SOL bought, 30 s', sell30: 'SOL sold, 30 s', buyShare30: 'Share of buying, 30 s', buyShare120: 'Share of buying, 2 min', active30: 'Busy seconds', speedUp: 'Volume speeding up', bigTrade: 'Biggest trade', wobble: 'Price wobble', liquidity: 'SOL in the pool', migrated: 'Has migrated', topPct: 'Top holders', devPct: 'Creator holds', holders: 'Number of holders', botPct: 'Bots hold', devMints: 'Coins by this creator', devRate: 'Creator success rate' };
function fact(id, v) {
  const n = v.coins, box = $(id);
  if (box.dataset.k === `${n}:${v.avg}`) return;
  box.dataset.k = `${n}:${v.avg}`; box.className = n ? tone(v.avg) : '';
  box.replaceChildren(n ? pct(v.avg) : '-', el('small', '', `a coin, ${n} coins`));
}
function lastSale(t) { icon($('c-icon'), t); text($('c-sym'), t.sym); text($('c-why'), `${t.book === 'practice' ? 'Practice, ' : ''}${{ stop: 'hit the stop', target: 'reached the target', trail: 'fell from its high', time: 'time was up' }[t.why]} after ${ago(t.held)}`); text($('c-pct'), pct(t.pct)); $('c-pct').className = tone(t.pct); }

// ---- things that just happened
const byMint = (box, mint) => [...$(box).children].find((n) => n.dataset.mint === mint) || $(box).firstElementChild || $(box);
let talkUntil = 0, guardAt = 0, tapeAt = 0;
function happened(e, live = true) {
  if (e.kind !== 'filled') { const row = el('li', '', el('time', '', new Date(e.t).toLocaleTimeString('en-GB')), el('span', '', e.text)); row.title = e.text; $('log').prepend(row); while ($('log').children.length > 40) $('log').lastChild.remove(); }
  if (e.bot === 'guard' && (!live || Date.now() - guardAt > 900)) {
    guardAt = Date.now(); icon($('g-icon'), e); text($('g-sym'), e.sym); text($('g-why'), e.text.replace(/^.*? (passes|refused: )/, (m, w) => (w === 'passes' ? 'passes' : ''))); text($('g-state'), e.kind === 'safe' ? 'Safe' : 'Refused'); $('g-state').className = e.kind === 'safe' ? 'win' : 'loss';
    list($('switches'), e.checks, (c) => c[0], () => el('li', '', el('i'), el('span')), (n, c) => { n.className = c[1] ? 'on' : 'off'; text(n.children[1], c[0]); });
  } else if (e.bot === 'guard') return;
  if (!live) return;
  const big = ['buy', 'sell', 'lesson', 'demote', 'migrate'].includes(e.kind);
  if (big || Date.now() > talkUntil) { text($('speech'), e.text); talkUntil = Date.now() + (big ? 3200 : 1500); }
  const base = { bot: e.bot, icon: e.icon, sym: e.sym, urgent: big };
  if (e.kind === 'new' || e.kind === 'migrate') bots.act({ ...base, target: () => byMint('tiles', e.mint), carry: 'in', label: e.kind === 'migrate' ? 'Migrated' : e.sym });
  else if (e.bot === 'guard') bots.act({ ...base, target: () => $('g-icon'), carry: 'out', label: e.kind === 'safe' ? 'Safe' : 'Refused', tone: e.kind === 'safe' ? undefined : LOSS });
  else if (e.kind === 'read') { if (Date.now() - tapeAt < 700) return; tapeAt = Date.now(); bots.act({ ...base, target: () => byMint('charts', e.mint), carry: 'in', label: `${Math.round(e.v * 100)}% buying` }); }
  else if (e.kind === 'buy') bots.act({ ...base, target: () => byMint('holding', e.mint), carry: 'out', label: e.book === 'practice' ? 'Practice' : usd(e.usd) });
  else if (e.kind === 'sell') { bots.act({ ...base, target: () => $('c-icon'), carry: 'out', label: pct(e.pct), tone: e.pct > 0 ? WIN : LOSS }); bots.feel(e.pct); }
  else if (e.bot === 'brain') bots.act({ ...base, target: () => $('b-note') });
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
  $('d-link').href = `https://pump.fun/coin/${encodeURIComponent(mint)}`;
  if (!$('coin').open) $('coin').showModal();
}
$('coin').addEventListener('click', (e) => { if (e.target === $('coin')) $('coin').close(); });
$('coin').addEventListener('close', () => { detail = null; });
setInterval(() => { if (detail) openCoin(detail); }, 2000);

$('pause').addEventListener('click', async () => { await fetch(`/api/pause?on=${S?.paused ? 0 : 1}`, { method: 'POST' }); });

const source = new EventSource('/api/live');
source.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.past) { $('log').replaceChildren(); d.past.forEach((e) => happened(e, false)); }
  if (d.state) show(d.state);
  d.events.forEach((e) => happened(e));
};
source.onerror = () => { $('feed').classList.remove('on'); text($('feed').lastElementChild, 'Grokbot is not running. Start it with npm start.'); };
