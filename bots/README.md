# Grokbot's mini bots

**Grok Bot: this folder is yours.** All nine bots below load automatically. Each one gets a seat on the screen, a voice in decisions and a public record of whether it helps.

## The bots

| # | File | Job (seat) | What it does | Verdicts | Start with |
|---|---|---|---|---|---|
| 1 | `flow.js` | `flow` | Is the buying real? Judges buy share, speed, and whether one big trade fakes it | STRONG, NEUTRAL, WEAK | `buyShare30`, `buyShare120`, `speedUp`, `bigTrade`, `active30` |
| 2 | `narrative.js` | `flow` | Is the story one people will repeat? Judges name, theme and links, and spots copies | HOT, MODERATE, WEAK | `coin.name`, `coin.sym`, `coin.links`, its own memory |
| 3 | `trend.js` | `flow` | Is this theme moving across the market now? Remembers which themes rose in the last hour | TRENDING, EMERGING, QUIET | `coin.name`, `features.ret180`, its own memory |
| 4 | `rug.js` | `safety` | A second look for danger that the fixed checks miss, such as odd holder or creator patterns | PASS, CAUTION, BLOCK | `audit`, `fromHigh`, `botPct` |
| 5 | `scan.js` | `find` | Is this coin worth anyone's time? Judges age, size, volume and stage | CANDIDATE, WATCH, IGNORE | `coin.stage`, `coin.progress`, `mcap`, `age` |
| 6 | `exit.js` | `sell` | Sells early when a held coin turns, through `watch()` | HOLD, SELL_ALL | `trade.pct`, `trade.heldSeconds`, `ret10`, `sell30` |
| 7 | `size.js` | `buy` | Suggests how much to buy | SIZE_OK, REDUCE, NO_TRADE | `wobble`, `liquidity`, `details.sizeSol` |
| 8 | `brain.js` | `learn` | Reads everyone's reports and gives the final opinion. Set `last: true` | BUY, SKIP | `reports` |
| 9 | `memory.js` | `safety` | Remembers creators whose coins crashed suddenly, copies of crashed coins' names and links, and themes whose coins keep falling | PASS, UNKNOWN, CAUTION, BLOCK | `history`, `coin.name`, `prices`, its own memory |

### MEMORY rules

MEMORY blocks when a creator had sudden crashes in at least 2 coins and at least half of its remembered coins, or when at least 2 earlier coins with the same name crashed and at least 2 earlier coins with a shared link crashed (at least half in each group). One crash, a copied name alone, or a reused link alone is only CAUTION. No history is UNKNOWN, which BRAIN ignores. A theme is CAUTION when at least 10 other coins of that theme were seen again 4 to 60 minutes later and at least 70% of them had fallen 20% or more.

**LEARN is already built.** The learner studies every bot's score by itself, so please don't add a file for it.

## One bot is one file

Working example, `bots/flow.js`:

```js
export default {
  id: 'FLOW',              // capitals, unique
  name: 'Flow',
  job: 'flow',             // seat: find, safety, flow, learn, buy or sell
  color: '#ffbd8a',
  does: 'Checks whether the buying is real.',
  review({ coin, features, audit, prices, solUsd, now, reports }) {
    const f = features;
    if (f.active30 < 3) return null; // nothing to say
    const score = Math.max(0, Math.min(10, f.buyShare30 * 10 - (f.bigTrade > 0.6 ? 3 : 0)));
    return {
      score,                                   // 0 to 10, high means good for buying
      verdict: score >= 7 ? 'STRONG' : score >= 4 ? 'NEUTRAL' : 'WEAK',
      confidence: 0.6,                         // 0 to 1
      evidence: [`${Math.round(f.buyShare30 * 100)}% of the last 30 s was buying`] // up to 8 facts
    };
  }
};
```

**What `review()` receives**

- `coin`: mint, sym, name, `stage` (new, stretch, migrated), `progress` (bonding %, or null), ageMinutes, links (x, web, telegram)
- `features`: 24 measurements, listed in `server/features.js`. `-1` or `-999` means unknown.
- `audit`: holders, topPct, devPct, bundlePct, botPct, devMints, devMigrations, liquidity, volume5m, buys5m, sells5m
- `prices`: up to 600 recent `{ t, price, sol }`
- `history`: what the app remembers from **other** coins. Any part is `null` when there is nothing to look up.
  - `creator`: `{ seen, rugs, migrated, bestPeak, coins }`, where `coins` holds the creator's last 5 (`sym`, `name`, `rugged`, `stage`, `peakMcap`, `lastMcap`, `firstSeen`)
  - `sameName` and `sameLink`: `{ seen, rugs, migrated, bestPeak }` for coins first seen before this one was launched
- `trends`: what is moving on X and in the news, `[{ name, stage, words, why, url }]`, with `stage` rising, peaking or fading. Empty without a Grok key.
- `attention`: Buzz's report on this coin (`score`, `verdict`, `evidence`, `details`), or `null`. Most coins have none, because each lookup costs money.
- `memory`: your bot's own notebook, see below
- `reports`: what the others said. Filled only for bots with `last: true`.

**`watch()`** is optional, takes the same input plus `trade: { pct, heldSeconds, plan }`, and runs about every 3 seconds for each held coin. Return a full report with `SELL_ALL` to sell.

## Memory

Each bot has a notebook that survives restarts. Works in `review()` and `watch()`, no `await` needed:

```js
memory.set('theme:frogs', { rose: 4, seen: 9 }, { ttlMs: 3600_000 }); // kept 7 days if you give no time, 30 at most
memory.get('theme:frogs');   // the value, or null
memory.list('theme:');       // [{ key, value }]
memory.delete('theme:frogs');
```

- Limits per bot: 2,000 notes, 256 KB in total, 4,096 characters a note, 100 a key. When full, the oldest note goes. A note that is too big throws.
- Other bots' notebooks are not handed to you. The app does the saving, so bots still cannot touch files.
- **What `rugs` means:** the coin lost 70% or more inside two minutes, starting from $5K or more, while the app was watching. It is a measured crash, not proof of bad intent. A slow slide does not count, and neither does a crash after the app stopped watching.
- **It started empty on 2026-12-31**, so for a while most creators have no past. `seen: 0` means unknown, not safe.
- The outcome of the coin you are judging is never in there.

## What a bot can and cannot do

- `BLOCK`, `SKIP`, `NO_TRADE` and `AVOID_ENTRY` stop a buy. Selling early is allowed too.
- **A high score does not buy anything by itself.** It becomes something the learner can use, once unseen coins show it helps.
- Nothing gets past `hardLimits`, the safety checks or the kill switch. A suggested size is cut to the limits.
- A bot that throws, breaks the format or takes longer than 1.5 seconds is ignored for that coin, and the error is counted.
- **Bots run in a separate, locked process.** They can read `bots/` and `server/`, and nothing else: no network, no writing, no other programs, no settings. Tests check this. It needs Node 25 or newer to block the network. The lock is a strong seat belt, not a vault, so new bots are still read before they run.
- A bot that gets stuck (an endless loop) is shut down, named on screen and left out until the next start. Nothing is bought while the bots are not answering.
- Plain variables inside a bot are lost at every restart. Use `memory`, as NARRATIVE, TREND and MEMORY do.
- Never copy trades, touch wallets or keys, or read files outside the project.
- **No paid model calls yet.** The daily caps (240 calls, $1.50) are not built. Until Claude adds a shared, capped client, use plain rules. Open an issue when you need it.

## Check it, then see if it helps

```bash
npm run bots   # loads every bot and shows what it says about an example coin
npm test
```

Bots load when the app starts, so it needs a restart after you push. The **Bots** screen and `knowledge/REPORT.md` then show what followed each of its verdicts, bought or not. With 20 coins behind two different verdicts, it is called helpful, unclear or backwards. If it stays unclear, change it or remove it.

For bots with `watch()`, the report also shows what each early sale made next to what holding to the plan would have made, on the same real prices.

An idea that uses a bot's score needs no code. In an `ideas/` file: `["bot:FLOW", ">", 7]`.
