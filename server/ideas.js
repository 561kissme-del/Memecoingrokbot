// Ideas are small JSON files in /ideas. Anyone on the team (Grokbot, Claude, the owner) can add one and it gets tested.
import fs from 'node:fs';
import path from 'node:path';
import { PLANS } from './config.js';
import { NAMES } from './features.js';

export function checkIdea(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return 'needs a name';
  if (!PLANS[raw.plan]) return `plan must be one of ${Object.keys(PLANS).join(', ')}`;
  if (!Array.isArray(raw.when) || !raw.when.length) return 'needs at least one rule in "when"';
  for (const r of raw.when) if (!Array.isArray(r) || !(NAMES.includes(r[0]) || /^bot:[A-Z][A-Z0-9_]+$/.test(r[0])) || !['>', '<'].includes(r[1]) || typeof r[2] !== 'number') return `bad rule ${JSON.stringify(r)}`;
  return null;
}

/** An idea's clock starts when its rules are first seen. Changing the rules restarts it. */
export function loadIdeas(dir, store, now = Date.now()) {
  const seen = store.get('ideas', {}), out = [], problems = [];
  if (!fs.existsSync(dir)) return { ideas: out, problems };
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')), bad = checkIdea(raw);
      if (bad) { problems.push(`${file}: ${bad}`); continue; }
      const key = JSON.stringify([raw.when, raw.plan]);
      if (seen[file]?.key !== key) seen[file] = { key, at: now };
      out.push({ kind: 'idea', id: `${file}@${seen[file].at}`, file, name: raw.name.trim(), author: raw.author || 'unknown', why: raw.why || '', when: raw.when, plan: raw.plan, addedAt: seen[file].at });
    } catch (e) { problems.push(`${file}: ${e.message}`); }
  }
  store.set('ideas', seen);
  return { ideas: out, problems };
}
