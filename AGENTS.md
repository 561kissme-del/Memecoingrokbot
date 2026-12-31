# How the running bot works

This describes the code that exists today. Roles and rules are in `CLAUDE.md`, the target is `docs/PLAN.md`, and `docs/STATUS.md` says how far the code is from it. Then read `knowledge/REPORT.md` (written by the running bot) and `knowledge/NOTES.md` (measurements).

## The goal

A Solana-only meme coin trader that learns from its own results and becomes profitable. It trades **pretend money on real live prices**. It holds no keys and cannot send a transaction. Do not add real trading, wallets or keys: that is the owner's decision alone.

## Working together

Grok Bot plans and reviews, Claude builds, the owner decides (`CLAUDE.md`). Pull before you start and run `npm test` before you push. Never commit keys, `.env`, or anything in `data/`.

## How to add a mini bot

One file in `bots/`. **Which ones to add, and how: [`bots/README.md`](bots/README.md).**

## How to add an idea (no code needed)

**Ask the owner first.** They want the bot to decide by itself, so `ideas/` is empty on purpose.

Put a JSON file in `ideas/`:

```json
{
  "name": "Dip and turn",
  "author": "Grokbot",
  "why": "One sentence on why this should work.",
  "plan": "swing",
  "when": [["fromHigh", ">", 20], ["ret10", ">", 3]]
}
```

- `when`: every rule must be true. Each is `[measurement, ">" or "<", number]`. The measurements are listed in `server/features.js`.
- `plan`: how it sells. `scalp` (45 s), `swing` (4 min) or `runner` (20 min). Numbers are in `server/config.js`.
- An idea is judged **only on coins seen after it was added**, so it cannot be fitted to the past. Changing its rules restarts its clock.
- Ideas are re-read at each lesson. The results appear in `knowledge/REPORT.md`.

## How it learns

1. **Moments.** When a coin is busy, the bot records 24 measurements, then replays all three selling plans on the real prices that follow. Every busy coin counts, bought or not, so there is no hindsight in what gets recorded.
2. **Lessons.** At 120 coins, then every 60 more. Small boosted trees learn from the oldest 55% of coins, the next 20% set how picky to be, and the newest 25% are the exam.
3. **The first exam.** At least 20 coins bought, profitable even without its best coin, better than the coin flip, and about 90% certain to be above zero.
4. **The second exam.** The same, but on 40 coins that appeared after the first pass, judged once, and about 97.5% certain. One strategy at a time. An idea that fails starts again on new coins only.
   **Selling** is learned apart from buying. While a safe coin is followed, 13 checks record what selling then would pay and how holding ended. A seller must beat holding and beat selling everything at one fixed time, in both exams. It can only sell earlier; stops always work.
5. **The balance.** Only a strategy that passed both may trade the 10 SOL balance. It is retired if it averages worse than -3% after 20 live coins.
6. **Proof.** 100 live coins, beating the coin flip, with the 95% range above zero. Until then nobody says "profitable".

## Rules that keep it honest

- Buys and sells fill 1 second late, and pay pump.fun's fee (1.25%, less on big migrated coins), 0.35% for slippage and $0.03 each way, plus the price push. Practice uses 0.15 SOL a trade.
- The coin flip buys every safe moment with the same exits. Beating it is the least a strategy must do.
- Learning can never change the safety checks (`server/guard.js`) or the risk limits (`server/risk.js`, numbers from `strategy/`). A newer strategy file may tighten `hardLimits`; anything looser is ignored and shown on screen.
- Several buys of one coin count as one piece of evidence.
- Not copy trading: a known wallet buying is not a reason to buy.

## Map

- `server/feed.js` live prices. `engine.js` the working day. `guard.js` safety. `features.js` measurements. `sim.js` one pretend trade. `learner.js` lessons and exams. `seller.js` learns when to sell early. `crew.js` holds the rules for the mini bots, `crew-host.js` runs them in a locked process (`crew-child.js`). `grok.js` is the only door to paid Grok calls and holds the daily cap. `buzz.js` checks attention, news, trends and tech. `memory.js` is each bot's notebook. `history.js` and `store.js` remember coins, creators, names and links. `strategy.js` loads the limits. `risk.js` is the last gate before a buy. `report.js` writes the knowledge.
- `public/bots.js` draws Grokbot and its mini bots. `public/app.js` fills the screen. Arms move only for real events.
- `data/` is the local memory (SQLite), not in git.
