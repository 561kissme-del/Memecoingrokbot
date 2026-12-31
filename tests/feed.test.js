import assert from 'node:assert/strict';
import test from 'node:test';
import { createFeed } from '../server/feed.js';

test('junk from a price server never stops the app, and a silent launch line reconnects', (t) => {
  const real = { ws: globalThis.WebSocket, fetch: globalThis.fetch }, lines = [];
  globalThis.fetch = async () => { throw new Error('offline'); };
  globalThis.WebSocket = class { constructor(url) { this.url = url; this.readyState = 1; lines.push(this); } send() {} close() { this.onclose?.(); } };
  t.after(() => { globalThis.WebSocket = real.ws; globalThis.fetch = real.fetch; });
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_800_000_000_000 });
  let created = 0; const feed = createFeed({ onPrice() {}, onCreate() { created++; if (created === 2) throw new Error('surprise'); }, onMigrate() {}, onFinished() {}, onLost() {} });
  feed.start(); t.after(() => feed.stop());
  const launch = () => lines.filter((l) => l.url.includes('pumpportal')), stream = lines.find((l) => !l.url.includes('pumpportal'));
  for (const data of ['not json', 'null', '{"method":"accountNotification"}', '{"method":"accountNotification","params":{}}']) stream.onmessage({ data });
  launch()[0].onmessage({ data: '<html>' });
  for (let i = 0; i < 3; i++) launch()[0].onmessage({ data: '{"txType":"create","pool":"pump","mint":"x"}' });
  assert.equal(created, 3); assert.ok(feed.status().odd >= 4);
  t.mock.timers.tick(60_000); assert.equal(launch().length, 1);
  t.mock.timers.tick(40_000); assert.equal(launch().length, 2);
  launch()[0].onmessage({ data: '{"txType":"create","pool":"pump","mint":"y"}' }); assert.equal(created, 3); // the old line is ignored
});
