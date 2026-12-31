import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS moments(id INTEGER PRIMARY KEY, mint TEXT, sym TEXT, t INTEGER, end INTEGER, safe INTEGER, x TEXT, y TEXT);
    CREATE INDEX IF NOT EXISTS moments_t ON moments(t);
    CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY, book TEXT, brain TEXT, mint TEXT, sym TEXT, icon TEXT, plan TEXT, usd REAL, entry REAL, exit REAL, pct REAL, pnl REAL, opened INTEGER, closed INTEGER, why TEXT);
    CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY, at INTEGER, body TEXT);
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  const has = db.prepare('PRAGMA table_info(trades)').all().map((c) => c.name);
  if (!has.includes('bot')) db.exec('ALTER TABLE trades ADD COLUMN bot TEXT');
  if (!has.includes('held')) db.exec('ALTER TABLE trades ADD COLUMN held REAL');
  const q = {
    moment: db.prepare('INSERT INTO moments(mint,sym,t,end,safe,x,y) VALUES(?,?,?,?,?,?,?)'),
    rows: db.prepare('SELECT mint,t,end,x,y FROM moments WHERE safe=1 ORDER BY t DESC LIMIT ?'),
    count: db.prepare('SELECT COUNT(*) n, COUNT(DISTINCT mint) coins FROM moments WHERE safe=1'),
    bySafe: db.prepare('SELECT mint,safe,y FROM moments WHERE t>?'),
    trade: db.prepare('INSERT INTO trades(book,brain,mint,sym,icon,plan,usd,entry,exit,pct,pnl,opened,closed,why,bot) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
    held: db.prepare('UPDATE trades SET held=? WHERE id=?'), early: db.prepare('SELECT bot,mint,pct,held FROM trades WHERE bot IS NOT NULL AND held IS NOT NULL'),
    trades: db.prepare('SELECT * FROM trades ORDER BY id DESC LIMIT ?'),
    tradesOf: db.prepare('SELECT mint,pct,opened FROM trades WHERE book=? AND brain=? ORDER BY id'),
    lesson: db.prepare('INSERT INTO lessons(at,body) VALUES(?,?)'),
    lessons: db.prepare('SELECT body FROM lessons ORDER BY id DESC LIMIT ?'),
    get: db.prepare('SELECT v FROM meta WHERE k=?'), set: db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
  };
  return {
    addMoment: (m) => q.moment.run(m.mint, m.sym, m.t, m.end, m.safe ? 1 : 0, JSON.stringify(m.x), JSON.stringify(m.y)),
    rows: (limit = 25_000) => q.rows.all(limit).reverse().map((r) => ({ mint: r.mint, t: r.t, end: r.end, x: JSON.parse(r.x), y: JSON.parse(r.y) })),
    count: () => q.count.get(),
    outcomes: (since = 0) => q.bySafe.all(since).map((r) => ({ mint: r.mint, safe: r.safe, y: JSON.parse(r.y) })),
    addTrade: (t) => q.trade.run(t.book, t.brain, t.mint, t.sym, t.icon ?? null, t.plan, t.usd, t.entry, t.exit, t.pct, t.pnl, t.opened, t.closed, t.why, t.bot ?? null).lastInsertRowid,
    setHeld: (id, pct) => q.held.run(pct, id), early: () => q.early.all(),
    trades: (n = 200) => q.trades.all(n), tradesOf: (book, brain) => q.tradesOf.all(book, brain),
    addLesson: (l) => q.lesson.run(l.at, JSON.stringify(l)), lessons: (n = 30) => q.lessons.all(n).map((r) => JSON.parse(r.body)),
    get: (k, d = null) => { const r = q.get.get(k); return r ? JSON.parse(r.v) : d; }, set: (k, v) => q.set.run(k, JSON.stringify(v)),
    close: () => db.close()
  };
}
