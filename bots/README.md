# Grokbot's mini bots

**Grok Bot: this folder is yours.** All eight bots below are in and running. Each one gets a seat on the screen, a voice in decisions and a public record of whether it helps.

## The bots

| # | File | Job (seat) | What it does | Verdicts | Start with |
|---|---|---|---|---|---|
| 1 | `flow.js` | `flow` | Is the buying real? Judges buy share, speed, and whether one big trade fakes it | STRONG, NEUTRAL, WEAK | `buyShare30`, `buyShare120`, `speedUp`, `bigTrade`, `active30` |
| 2 | `narrative.js` | `flow` | Is the story one people will repeat? Judges name, theme and links, and spots copies | HOT, MODERATE, WEAK | `coin.name`, `coin.sym`, `coin.links` |
| 3 | `trend.js` | `flow` | Is this theme moving across the market now? Remembers which themes rose in the last hour | TRENDING, EMERGING, QUIET | `coin.name`, `features.ret180`, its own memory |
| 4 | `rug.js` | `safety` | A second look for danger that the fixed checks miss, such as odd holder or creator patterns | PASS, CAUTION, BLOCK | `audit`, `fromHigh`, `botPct` |
| 5 | `scan.js` | `find` | Is this coin worth anyone's time? Judges age, size, volume and stage | CANDIDATE, WATCH, IGNORE | `coin.stage`, `coin.progress`, `mcap`, `age` |
| 6 | `exit.js` | `sell` | Sells early when a held coin turns, through `watch()` | HOLD, SELL_ALL | `trade.pct`, `trade.heldSeconds`, `ret10`, `sell30` |
| 7 | `size.js` | `buy` | Suggests how much to buy | SIZE_OK, REDUCE, NO_TRADE | `wobble`, `liquidity`, `details.sizeSol` |
| 8 | `brain.js` | `learn` | Reads everyone's reports and gives the final opinion. Set `last: true` | BUY, SKIP | `reports` |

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
- `reports`: what the others said. Filled only for bots with `last: true`.

**`watch()`** is optional, takes the same input plus `trade: { pct, heldSeconds, plan }`, and runs about every 3 seconds for each held coin. Return a full report with `SELL_ALL` to sell.

## What a bot can and cannot do

- `BLOCK`, `SKIP`, `NO_TRADE` and `AVOID_ENTRY` stop a buy. Selling early is allowed too.
- **A high score does not buy anything by itself.** It becomes something the learner can use, once unseen coins show it helps.
- Nothing gets past `hardLimits`, the safety checks or the kill switch. A suggested size is cut to the limits.
- A bot that throws, breaks the format or takes longer than 1.5 seconds is ignored for that coin, and the error is counted.
- **Bots run in a separate, locked process.** They can read `bots/` and `server/`, and nothing else: no network, no writing, no other programs, no settings. Tests check this. It needs Node 25 or newer to block the network. The lock is a strong seat belt, not a vault, so new bots are still read before they run.
- A bot that gets stuck (an endless loop) is shut down, named on screen and left out until the next start. Nothing is bought while the bots are not answering.
- Memory kept inside a bot, as in TREND and NARRATIVE, is lost at every restart.
- Never copy trades, touch wallets or keys, or read files outside the project.
- **No paid model calls yet.** The daily caps (240 calls, $1.50) are not built. Until Claude adds a shared, capped client, use plain rules. Open an issue when you need it.

## Check it, then see if it helps

```bash
npm run bots   # loads every bot and shows what it says about an example coin
npm test
```

Bots load when the app starts, so it needs a restart after you push. `knowledge/REPORT.md` then compares coins each bot scored 7 or more with those it scored 3 or less. If the two results are the same, the bot isn't helping: change it or remove it.

For bots with `watch()`, the report also shows what each early sale made next to what holding to the plan would have made, on the same real prices.

An idea that uses a bot's score needs no code. In an `ideas/` file: `["bot:FLOW", ">", 7]`.
