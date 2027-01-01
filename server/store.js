import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_AGE_MS } from './config.js';
import { linkKey, nameKey } from './history.js';

export function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS moments(id INTEGER PRIMARY KEY, mint TEXT, sym TEXT, t INTEGER, end INTEGER, safe INTEGER, x TEXT, y TEXT);
    CREATE INDEX IF NOT EXISTS moments_t ON moments(t);
    CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY, book TEXT, brain TEXT, mint TEXT, sym TEXT, icon TEXT, plan TEXT, usd REAL, entry REAL, exit REAL, pct REAL, pnl REAL, opened INTEGER, closed INTEGER, why TEXT);
    CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY, at INTEGER, body TEXT);
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  const has = db.prepare('PRAGMA table_info(trades)').all().map((c) => c.name);
  if (!has.includes('bot')) db.exec('ALTER TABLE trades ADD COLUMN bot TEXT');
  if (!has.includes('held')) db.exec('ALTER TABLE trades ADD COLUMN held REAL');
  if (!has.includes('said')) db.exec('ALTER TABLE trades ADD COLUMN said TEXT');
  if (!has.includes('best')) db.exec('ALTER TABLE trades ADD COLUMN best REAL');
  if (!db.prepare('PRAGMA table_info(moments)').all().some((c) => c.name === 'said')) db.exec('ALTER TABLE moments ADD COLUMN said TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS coins(mint TEXT PRIMARY KEY, sym TEXT, name TEXT, namekey TEXT, dev TEXT, born INTEGER, first INTEGER, last INTEGER, stage TEXT, guard TEXT, why TEXT, first_mcap REAL, peak_mcap REAL, low_mcap REAL, last_mcap REAL, worst2m REAL, rugged INTEGER, said TEXT);
    CREATE INDEX IF NOT EXISTS coins_dev ON coins(dev); CREATE INDEX IF NOT EXISTS coins_name ON coins(namekey);
    CREATE TABLE IF NOT EXISTS links(link TEXT, mint TEXT, PRIMARY KEY(link, mint));
    CREATE TABLE IF NOT EXISTS checks(id INTEGER PRIMARY KEY, mint TEXT, t INTEGER, end INTEGER, k INTEGER, sell REAL, x TEXT, y TEXT);
    CREATE TABLE IF NOT EXISTS notebook(bot TEXT, k TEXT, v TEXT, expires INTEGER, at INTEGER, PRIMARY KEY(bot, k));`);
  // Coins over the age limit are no longer traded, so what was learned from them is set aside, not deleted.
  let setAside = 0;
  for (const t of ['moments', 'checks']) {
    if (db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'old')) continue;
    db.exec(`ALTER TABLE ${t} ADD COLUMN old INTEGER DEFAULT 0`);
    setAside += Number(db.prepare(`UPDATE ${t} SET old=1 WHERE json_extract(x,'$.age')>=?`).run(MAX_AGE_MS / 60_000).changes);
  }
  db.prepare('DELETE FROM notebook WHERE expires<?').run(Date.now());
  db.exec('DELETE FROM checks WHERE id <= (SELECT MAX(id) FROM checks) - 200000'); // only the newest ones are studied
  const sum = 'COUNT(*) seen, COALESCE(SUM(rugged),0) rugs, COALESCE(SUM(stage=\'migrated\'),0) migrated, MAX(peak_mcap) bestPeak';
  const q = {
    moment: db.prepare('INSERT INTO moments(mint,sym,t,end,safe,x,y,said) VALUES(?,?,?,?,?,?,?,?)'),
    check: db.prepare('INSERT INTO checks(mint,t,end,k,sell,x,y) VALUES(?,?,?,?,?,?,?)'), checks: db.prepare('SELECT mint,t,end,k,sell,x,y FROM checks WHERE old=0 ORDER BY id DESC LIMIT ?'), checkCount: db.prepare('SELECT COUNT(*) n, COUNT(DISTINCT mint) coins FROM checks WHERE old=0'),
    rows: db.prepare('SELECT mint,t,end,x,y,said FROM moments WHERE safe=1 AND old=0 ORDER BY t DESC LIMIT ?'),
    count: db.prepare('SELECT COUNT(*) n, COUNT(DISTINCT mint) coins FROM moments WHERE safe=1 AND old=0 AND end<=?'),
    bySafe: db.prepare('SELECT mint,safe,y FROM moments WHERE t>? AND old=0'),
    trade: db.prepare('INSERT INTO trades(book,brain,mint,sym,icon,plan,usd,entry,exit,pct,pnl,opened,closed,why,bot,said,best) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
    held: db.prepare('UPDATE trades SET held=? WHERE id=?'), early: db.prepare('SELECT bot,mint,pct,held FROM trades WHERE bot IS NOT NULL AND held IS NOT NULL'),
    trades: db.prepare('SELECT * FROM trades ORDER BY id DESC LIMIT ?'),
    tradesOf: db.prepare('SELECT mint,pct,opened FROM trades WHERE book=? AND brain=? ORDER BY id'),
    coin: db.prepare(`INSERT INTO coins VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(mint) DO UPDATE SET sym=excluded.sym, name=excluded.name, namekey=excluded.namekey, dev=COALESCE(excluded.dev,dev), last=excluded.last, stage=excluded.stage, guard=excluded.guard, why=excluded.why,
      low_mcap=CASE WHEN excluded.peak_mcap>=peak_mcap THEN excluded.low_mcap ELSE MIN(low_mcap,excluded.low_mcap) END, peak_mcap=MAX(peak_mcap,excluded.peak_mcap), last_mcap=excluded.last_mcap, worst2m=MAX(worst2m,excluded.worst2m), rugged=MAX(rugged,excluded.rugged), said=COALESCE(excluded.said,said)`),
    link: db.prepare('INSERT OR IGNORE INTO links VALUES(?,?)'),
    byDev: db.prepare(`SELECT ${sum} FROM coins WHERE dev=? AND mint<>?`), devLast: db.prepare('SELECT sym,name,rugged,stage,peak_mcap peakMcap,last_mcap lastMcap,first firstSeen FROM coins WHERE dev=? AND mint<>? ORDER BY first DESC LIMIT 5'),
    byName: db.prepare(`SELECT ${sum} FROM coins WHERE namekey=? AND mint<>? AND first<?`), byLink: db.prepare(`SELECT ${sum} FROM coins WHERE mint IN (SELECT mint FROM links WHERE link IN (?,?,?)) AND mint<>? AND first<?`),
    memoryOf: db.prepare(`SELECT ${sum}, COUNT(DISTINCT dev) creators FROM coins`), repeat: db.prepare('SELECT COUNT(*) n FROM (SELECT dev FROM coins WHERE dev IS NOT NULL GROUP BY dev HAVING COUNT(*)>1)'),
    note: db.prepare('INSERT INTO notebook VALUES(?,?,?,?,?) ON CONFLICT(bot,k) DO UPDATE SET v=excluded.v, expires=excluded.expires, at=excluded.at'), unnote: db.prepare('DELETE FROM notebook WHERE bot=? AND k=?'), notes: db.prepare('SELECT bot,k,v,expires FROM notebook ORDER BY at, rowid'),
    lesson: db.prepare('INSERT INTO lessons(at,body) VALUES(?,?)'),
    lessons: db.prepare('SELECT body FROM lessons ORDER BY id DESC LIMIT ?'),
    get: db.prepare('SELECT v FROM meta WHERE k=?'), set: db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
  };
  return {
    addMoment: (m) => q.moment.run(m.mint, m.sym, m.t, m.end, m.safe ? 1 : 0, JSON.stringify(m.x), JSON.stringify(m.y), m.said ? JSON.stringify(m.said) : null),
    addChecks(m, list) { db.exec('BEGIN'); try { for (const c of list) q.check.run(m.mint, m.t, m.end, c.k, c.sell, JSON.stringify(c.x), JSON.stringify(c.y)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
    checks: (limit = 20_000) => q.checks.all(limit).reverse().map((r) => ({ ...r, x: JSON.parse(r.x), y: JSON.parse(r.y) })), checkCount: () => ({ ...q.checkCount.get() }),
    rows: (limit = 25_000) => q.rows.all(limit).reverse().map((r) => ({ mint: r.mint, t: r.t, end: r.end, x: JSON.parse(r.x), y: JSON.parse(r.y), said: r.said ? JSON.parse(r.said) : null })),
    count: (until = Number.MAX_SAFE_INTEGER) => q.count.get(until), setAside,
    outcomes: (since = 0) => q.bySafe.all(since).map((r) => ({ mint: r.mint, safe: r.safe, y: JSON.parse(r.y) })),
    addTrade: (t) => q.trade.run(t.book, t.brain, t.mint, t.sym, t.icon ?? null, t.plan, t.usd, t.entry, t.exit, t.pct, t.pnl, t.opened, t.closed, t.why, t.bot ?? null, t.said ? JSON.stringify(t.said) : null, t.best ?? null).lastInsertRowid,
    setHeld: (id, pct) => q.held.run(pct, id), early: () => q.early.all(),
    trades: (n = 200) => q.trades.all(n), tradesOf: (book, brain) => q.tradesOf.all(book, brain),
    /** Saves many coins at once: { mint, sym, name, dev, born, first, last, stage, guard, why, links, said, ...follow() }. */
    saveCoins(list) {
      db.exec('BEGIN');
      try {
        for (const c of list) {
          q.coin.run(c.mint, c.sym, c.name, nameKey(c.name), c.dev ?? null, c.born, c.first, c.last, c.stage, c.guard, c.why, c.firstMcap, c.peakMcap, c.lowAfterPeak, c.lastMcap, c.worst2m, c.rugged ? 1 : 0, c.said ? JSON.stringify(c.said) : null);
          for (const l of Object.values(c.links || {})) if (linkKey(l)) q.link.run(linkKey(l), c.mint);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    /** What is known about a coin's creator, name and links from OTHER coins. Null where there is nothing to look up. */
    history({ mint, dev, name, links = {}, first }) {
      const l = Object.values(links).map(linkKey).filter(Boolean).slice(0, 3), n = nameKey(name), none = (r) => ({ ...r });
      return {
        creator: dev ? { ...q.byDev.get(dev, mint), coins: q.devLast.all(dev, mint).map((c) => ({ ...c, rugged: Boolean(c.rugged) })) } : null,
        sameName: n ? none(q.byName.get(n, mint, first)) : null, sameLink: l.length ? none(q.byLink.get(l[0], l[1] ?? '', l[2] ?? '', mint, first)) : null
      };
    },
    remembered: () => ({ ...q.memoryOf.get(), repeatCreators: q.repeat.get().n }),
    notebook: { load() { const out = {}; for (const r of q.notes.all()) (out[r.bot] ||= []).push([r.k, JSON.parse(r.v), r.expires]); return out; }, save: (bot, k, v, expires) => (v === undefined ? q.unnote.run(bot, k) : q.note.run(bot, k, JSON.stringify(v), expires, Date.now())) },
    addLesson: (l) => q.lesson.run(l.at, JSON.stringify(l)), lessons: (n = 30) => q.lessons.all(n).map((r) => JSON.parse(r.body)),
    get: (k, d = null) => { const r = q.get.get(k); return r ? JSON.parse(r.v) : d; }, set: (k, v) => q.set.run(k, JSON.stringify(v)),
    close: () => db.close()
  };
}
