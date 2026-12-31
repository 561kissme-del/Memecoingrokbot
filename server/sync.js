// npm run sync: shares new knowledge with the team. Touches only /knowledge and /ideas.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
try {
  git('add', 'knowledge', 'ideas');
  if (git('diff', '--cached', '--name-only', '--', 'knowledge', 'ideas')) git('commit', '-m', 'Update what Grokbot knows', '--', 'knowledge', 'ideas');
  git('pull', '--rebase', '--autostash');
  git('push');
  console.log('Shared with the team.');
} catch { console.error('Could not sync. The message above says why.'); process.exitCode = 1; }
