// Safety checks. Learning and bots can never switch these off. Limits come from strategy/ and only get tighter.
import { GUARD } from './config.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// Jupiter never sends a zero: it leaves the fact out. For migrations a gap therefore counts as none, which is also the stricter reading.
// A creator's share is different: a gap often hides a real holding, so it is read from the chain and the larger number counts.
export function readAudit(asset, chain = null) {
  const a = asset.audit || {}, s = asset.stats5m || {}, link = (v) => (typeof v === 'string' && /^https?:\/\//.test(v) ? v.slice(0, 300) : null);
  return {
    at: Date.now(), chain, mintOff: chain?.mintOff ?? null, freezeOff: chain?.freezeOff ?? null, topPct: num(a.topHoldersPercentage),
    devPct: num(chain?.devPct) === null ? null : Math.max(chain.devPct, num(a.devBalancePercentage) ?? 0), bundlePct: num(a.bundlerStats?.holdingPct), botPct: num(a.botHoldersPercentage), devMints: num(a.devMints),
    devMigrations: num(a.devMigrations) ?? 0, holders: num(asset.holderCount), liquidity: num(asset.liquidity),
    volume5m: num((s.buyVolume || 0) + (s.sellVolume || 0)), buys5m: num(s.numBuys), sells5m: num(s.numSells),
    links: { x: link(asset.twitter), web: link(asset.website), telegram: link(asset.telegram) }
  };
}

export function guard(a, limits) {
  if (!a || !a.chain || a.topPct === null || a.liquidity === null || a.devPct === null || a.devMints === null) return { state: 'waiting', checks: [], why: 'waiting for safety facts' };
  const pct = (v) => (v === null ? 'unknown' : `${v.toFixed(v < 10 ? 1 : 0)}%`);
  const serial = a.devMints >= GUARD.serialMints && a.devMigrations / a.devMints < GUARD.serialRate, dev = Math.min(GUARD.devPct, limits.maxDevPct);
  const checks = [
    { id: 'Mint', ok: a.mintOff === true, detail: a.mintOff ? 'no new coins can be made' : 'new coins can still be made' },
    { id: 'Freeze', ok: a.freezeOff === true, detail: a.freezeOff ? 'wallets cannot be frozen' : 'wallets can be frozen' },
    { id: 'Rules', ok: a.chain.risky.length === 0, detail: a.chain.risky.length ? `risky token add-on (type ${a.chain.risky.join(', ')})` : 'no hidden token rules' },
    { id: 'Pool', ok: a.liquidity >= limits.minLiquidityUsd, detail: `$${Math.round(a.liquidity).toLocaleString('en-US')} in the pool` },
    { id: 'Top 10', ok: a.topPct <= limits.maxTop10Pct, detail: `top holders own ${pct(a.topPct)}` },
    { id: 'Creator', ok: a.devPct <= dev, detail: `creator holds ${pct(a.devPct)}` },
    { id: 'Bundle', ok: a.bundlePct === null || a.bundlePct <= GUARD.bundlePct, detail: a.bundlePct === null ? 'no bundle reported' : `bundles hold ${pct(a.bundlePct)}` },
    { id: 'History', ok: !serial, detail: serial ? `creator made ${a.devMints} coins, ${a.devMigrations} migrated` : `creator made ${a.devMints} coins` }
  ];
  const bad = checks.find((c) => !c.ok);
  return { state: bad ? 'unsafe' : 'safe', checks, why: bad ? bad.detail : 'passes all eight checks' };
}
