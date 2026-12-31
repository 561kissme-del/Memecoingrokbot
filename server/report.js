// Writes what Grokbot knows into /knowledge, so every partner starts from the same facts.
import fs from 'node:fs';
import path from 'node:path';
import { LEARN, PLANS } from './config.js';
import { FEATURES } from './features.js';

const pct = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);

const HELPS = { helps: 'helps', backwards: 'works backwards', unclear: 'no clear difference yet', same: 'always says the same', early: 'too early' };

export function reportText(r, now = Date.now()) {
  const l = r.lessons, b = r.brain;
  const lines = ['# What Grokbot knows right now', '', `Written by the bot itself on ${new Date(now).toISOString().slice(0, 16).replace('T', ' ')} UTC. Do not edit: it is overwritten after every lesson.`,
    'All money is pretend. Results are per coin, after fees, slippage and a 1 second delay each way.', '', '## Where it stands', '',
    `- **Trading the balance:** ${b.champion ? `${b.champion.name} (${b.champion.kind})` : 'nobody yet. No strategy has passed both exams, so the balance waits.'}`,
    b.candidate ? `- **Facing the second exam:** ${b.candidate.name}, needs ${b.candidate.need} new coins` : null,
    b.live ? `- **Live result:** ${pct(b.live.avg)} a coin over ${b.live.coins} coins, worst likely case ${pct(b.live.low)}. ${b.live.proven ? 'PROVEN.' : `Not proven (needs ${b.live.need} coins and a worst case above 0).`}` : null,
    `- **Balance:** ${r.equity.toFixed(3)} SOL, strategy ${r.strategy}`, `- **Studied:** ${b.moments} moments on ${b.coins} safe coins`,
    `- **Coin flip** (buying every safe moment, last 24 h): ${pct(r.flip.avg)} a coin over ${r.flip.coins} coins`,
    `- **Coins the Guard refused** would have made ${pct(r.refused.avg)} over ${r.refused.coins} coins`,
    `- **Practice trades:** ${r.practice.trades}, ${pct(r.practice.avg)} a coin`, ''].filter((x) => x !== null);
  if (l) {
    lines.push('## Last lesson', '', `${l.coins} coins studied. The exam used the newest ${l.examCoins} coins, which the model never saw.`, '', '| Strategy | By | Coins bought | Won | Per coin | Without its best | Coin flip | Passed |', '|---|---|---|---|---|---|---|---|');
    for (const e of l.exams) lines.push(`| ${e.name} | ${e.author || 'the learner'} | ${e.coins} | ${e.coins ? `${e.won.toFixed(0)}%` : '-'} | ${e.coins ? pct(e.avg) : '-'} | ${e.coins ? pct(e.avgNoBest) : '-'} | ${pct(e.flip)} | ${e.passed ? 'yes' : 'no'} |`);
    lines.push('', `Between exams it relearns every ${LEARN.refreshCoins} coins, ungraded. Practice follows the newest version, and only when it expects a profit after fees.`, '', `First exam: at least ${LEARN.minPickCoins} coins, a profit even without its best coin, better than the coin flip, and about 90% certain to be above zero.`, `Second exam: the same on ${LEARN.second.coins} coins that appeared after the first pass, judged once, and about 97.5% certain. Only then may it trade the balance.`, l.second ? `Last second exam: ${l.second.name}, ${pct(l.second.avg)} a coin on ${l.second.coins} coins, ${l.second.done ? (l.second.passed ? 'passed' : 'failed') : 'still running'}.` : '', '', '## What the model looks at most', '');
    for (const m of l.matters) lines.push(`- ${FEATURES[m.f] || m.f} (\`${m.f}\`): ${(m.share * 100).toFixed(0)}%`);
    lines.push('');
  } else lines.push('## Last lesson', '', `None yet. The first one starts at ${LEARN.firstCoins} coins.`, '');
  if (r.losses?.trades) lines.push('## Why trades lose', '', `Before fees and slippage ${pct(r.losses.before)} a coin, after them ${pct(r.losses.after)}. ${r.losses.lost} of ${r.losses.trades} trades lost.`, '', '| Reason | Trades | Per coin | Share of all losses |', '|---|---|---|---|', ...r.losses.reasons.map((x) => `| ${x.text} | ${x.trades} | ${pct(x.avg)} | ${Math.round(x.share * 100)}% |`), '');
  if (r.selling) { const q = r.selling; lines.push('## Learning when to sell', '', `${{ collecting: `Collecting: ${q.coins} of ${q.need} coins.`, learning: 'Not good enough yet, so it is not used.', practice: 'Passed the first exam. Used in practice trades only.', on: 'Passed both exams and in use.' }[q.state]} It can only sell earlier than the plan.`, ...(q.last ? ['', `Last test, ${q.last.coins} unseen coins: selling its way ${pct(q.last.sold)} a coin, holding ${pct(q.last.held)}, selling everything at one fixed time ${pct(q.last.clock)}.`] : []), ...(q.live ? ['', `Its real early sales: ${pct(q.live.sold)}, against ${pct(q.live.held)} if held (${q.live.coins} coins).`] : []), ''); }
  lines.push("## Grokbot's mini bots", '');
  if (!r.crew.length) lines.push('None yet. See `bots/README.md`.', '');
  else lines.push('Average result per coin after each verdict, kindest first, with the number of coins. A useful bot has clearly better results behind its kind verdicts. A judgement needs two verdicts with 20 coins each.', '', '| Bot | Desk | Reports | Errors | Vetoes | What its verdicts were followed by | Verdict on the bot |', '|---|---|---|---|---|---|---|',
    ...r.crew.map((b) => `| ${b.name} (\`${b.id}\`) | ${b.job} | ${b.reports} | ${b.errors}${b.lastError ? `: ${b.lastError.replaceAll('|', '/')}` : ''} | ${b.vetoes} | ${(b.record?.verdicts || []).map((v) => `${v.verdict} ${pct(v.avg)} (${v.coins})`).join(', ') || '-'} | ${HELPS[b.record?.helps?.state || 'early']} |`), '');
  for (const b of r.crew) { const e = b.record?.early; if (e?.trades) lines.push(`**${b.name}'s early sales:** ${pct(e.sold)} a coin, against ${pct(e.held)} if held to the plan (${e.coins} coins). ${e.low > 0 ? 'Selling early helps.' : 'Not certain yet.'}`, ''); }
  if (r.memory) lines.push('## Memory', '', `- ${r.memory.seen} coins from ${r.memory.creators} creators, ${r.memory.repeatCreators} of them seen more than once`, `- ${r.memory.rugs} coins crashed 70% or more inside two minutes, ${r.memory.migrated} migrated`, '');
  if (r.crewProblems.length) lines.push('Problems:', '', ...r.crewProblems.map((p) => `- ${p}`), '');
  if (r.ideaProblems.length) lines.push('## Ideas that could not be read', '', ...r.ideaProblems.map((p) => `- ${p}`), '');
  lines.push('## Exits it can choose', '', ...Object.values(PLANS).map((p) => `- **${p.name}:** stop ${p.stop * 100}%, trail ${p.trail * 100}%, target +${p.take * 100}%, at most ${p.maxMs / 60_000} min`), '');
  return lines.join('\n');
}

export function writeReport(dir, r) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'REPORT.md'), reportText(r));
  fs.writeFileSync(path.join(dir, 'champion.json'), `${JSON.stringify(r.champion, null, 1)}\n`);
}
