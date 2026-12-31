// npm run bots: loads every file in /bots and lets it judge one real-looking coin.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCrew } from './crew-host.js';
import { featuresOf } from './features.js';

const t = Date.now(), s = Array.from({ length: 180 }, (_, i) => ({ t: t - (180 - i) * 1000, p: 8e-8 * (1 + i / 300 + Math.sin(i / 9) / 40), l: 40 + i / 20 + Math.sin(i / 9), m: false }));
const audit = { topPct: 22, devPct: 2, bundlePct: 5, botPct: 4, devMints: 3, devMigrations: 1, holders: 140 };
const coin = { mint: 'ExampleMint1111111111111111111111111111pump', sym: 'EXMPL', name: 'Example Coin', stage: 'stretch', progress: 71, ageMinutes: 12, links: { x: null, web: null, telegram: null } };
const input = { coin, now: t, solUsd: 100, history: { creator: { seen: 3, rugs: 1, migrated: 0, bestPeak: 21000, coins: [{ sym: 'OLD', name: 'Old Coin', rugged: true, stage: 'new', peakMcap: 21000, lastMcap: 1900, firstSeen: t - 3600_000 }] }, sameName: { seen: 0, rugs: 0, migrated: 0, bestPeak: null }, sameLink: null }, features: featuresOf({ s, audit, bornAt: t - 720_000, migrated: false }, t, 100), audit, prices: s.map(({ t, p, l }) => ({ t, price: p, sol: l })), trade: null };
const crew = await loadCrew(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bots'));
const { reports, veto } = await crew.review(input);
await crew.watch({ ...input, trade: { pct: 12, heldSeconds: 60, plan: 'swing' } });
for (const b of crew.info()) console.log(`${b.errors ? 'FAIL' : 'ok  '} ${b.id} (${b.job}) ${b.errors ? b.lastError : reports[b.id] ? JSON.stringify(reports[b.id]) : 'no review'}`);
if (veto) console.log(`Veto by ${veto.id}`);
crew.problems.forEach((p) => console.log(`FAIL ${p}`));
if (!crew.size && !crew.problems.length) console.log('No bots yet. See bots/README.md');
const failed = crew.problems.length || crew.info().some((b) => b.errors);
crew.close();
process.exit(failed ? 1 : 0);
