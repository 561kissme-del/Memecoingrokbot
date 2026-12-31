// Safety checks. Learning can never switch these off.
import { GUARD } from './config.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function readAudit(asset) {
  const a = asset.audit || {};
  return {
    at: Date.now(), mintOff: a.mintAuthorityDisabled ?? null, freezeOff: a.freezeAuthorityDisabled ?? null, topPct: num(a.topHoldersPercentage),
    devPct: num(a.devBalancePercentage) ?? 0, bundlePct: num(a.bundlerStats?.holdingPct), botPct: num(a.botHoldersPercentage), devMints: num(a.devMints) ?? 0,
    devMigrations: num(a.devMigrations) ?? 0, holders: num(asset.holderCount)
  };
}

export function guard(a) {
  if (!a || a.mintOff === null || a.topPct === null) return { state: 'waiting', checks: [], why: 'waiting for safety facts' };
  const pct = (v) => (v === null ? 'unknown' : `${v.toFixed(v < 10 ? 1 : 0)}%`);
  const serial = a.devMints >= GUARD.serialMints && a.devMigrations / a.devMints < GUARD.serialRate;
  const checks = [
    { id: 'Mint', ok: a.mintOff === true, detail: a.mintOff ? 'No new coins can be made' : 'New coins can still be made' },
    { id: 'Freeze', ok: a.freezeOff === true, detail: a.freezeOff ? 'Wallets cannot be frozen' : 'Wallets can be frozen' },
    { id: 'Top 10', ok: a.topPct <= GUARD.topPct, detail: `top holders own ${pct(a.topPct)}` },
    { id: 'Creator', ok: a.devPct <= GUARD.devPct, detail: `creator holds ${pct(a.devPct)}` },
    { id: 'Bundle', ok: a.bundlePct === null || a.bundlePct <= GUARD.bundlePct, detail: a.bundlePct === null ? 'no bundle reported' : `bundles hold ${pct(a.bundlePct)}` },
    { id: 'History', ok: !serial, detail: serial ? `creator made ${a.devMints} coins, ${a.devMigrations} migrated` : `creator made ${a.devMints} coins` }
  ];
  const bad = checks.find((c) => !c.ok);
  return { state: bad ? 'unsafe' : 'safe', checks, why: bad ? bad.detail : 'passes all six checks' };
}
