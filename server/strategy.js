// Loads the newest strategy/strategy.vN.json. Hard limits can only get tighter than v1, whatever a newer file says.
import fs from 'node:fs';
import path from 'node:path';

const read = (o, key) => key.split('.').reduce((a, k) => a?.[k], o);

export function tighten(first, next) {
  const out = { ...first.hardLimits }, loosened = [], d = first.safetyPolicy.directions;
  const pick = (keys, better) => { for (const key of keys) { const k = key.replace('hardLimits.', ''), a = read(first, key), b = read(next, key); if (typeof b !== typeof a || b !== b) continue; if (better(b, a)) out[k] = b; else if (b !== a) loosened.push(k); } };
  pick(d.mayOnlyDecrease, (b, a) => b < a);
  pick(d.mayOnlyIncrease, (b, a) => b > a);
  for (const key of d.mustRemainTrue) if (read(next, key) === false) loosened.push(key.replace('hardLimits.', ''));
  return { limits: out, loosened };
}

export function loadStrategy(dir) {
  const files = fs.readdirSync(dir).map((f) => [f, Number(f.match(/^strategy\.v(\d+)\.json$/)?.[1])]).filter(([, n]) => n >= 1).sort((a, b) => a[1] - b[1]);
  const open = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const first = open('strategy.v1.json');
  let active = first; const problems = [];
  for (const [f] of files.reverse()) { try { const s = open(f); if (!(s.sizing?.basePositionPctOfEquity > 0)) throw new Error('sizing is missing'); active = s; break; } catch (e) { problems.push(`${f}: ${e.message}`); } }
  const { limits, loosened } = tighten(first, active);
  if (loosened.length) problems.push(`${active.version} tried to loosen ${loosened.join(', ')}. Ignored: only the owner may do that.`);
  return { version: active.version, limits, sizing: active.sizing, raw: active, problems };
}
