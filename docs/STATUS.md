# Status

Claude keeps this file updated during each work session.

**Last updated:** 2026-12-31
**Current phase:** parts of Phases 1, 2, 3 and 5. None is finished.
**Trading mode:** paper (live mode does not exist)
**Active strategy version:** v1, for hard limits and bet size only

## Current state

A dependency-free Node bot runs with `npm start` (or `npm run dev`) on localhost:8790. Grok Bot's nine mini bots run in it: see `bots/README.md`. Nothing is proven profitable.

## What works

- Launches and migrations from PumpPortal. Prices read from Solana about once a second, up to 260 accounts, with the 19 busiest coins streamed.
- The Board: New Pairs, Final Stretch and Migrated, with search, sort, market cap filter and a safe-only switch per column, remembered between visits.
- Eight safety checks. Mint authority, freeze authority and Token-2022 add-ons are read from the chain. The creator's share is read from the chain too, because Jupiter often leaves it out. A missing mint, holder, pool or creator fact blocks a buy. A missing bundle figure does not: it is shown as "no bundle reported".
- 10 SOL pretend balance behind one risk gate, plus a kill switch that survives restarts.
- A real sell quote is required before every buy.
- Grok Bot's nine mini bots, in a separate locked process. A stuck bot is shut down without delaying prices or sales. Records show whether each bot's scores help, and whether early sales beat holding.
- Memory that survives restarts: every coin with its creator, peak, low, crash and bot verdicts; a private notebook per bot; and a trade journal with every bot's verdict and score.
- The Bots screen: what followed each bot's verdicts, bought or not.
- Buzz and Meta (`server/buzz.js`), off until the owner adds `XAI_API_KEY` to `.env`. Buzz asks Grok who is talking about a coin, what news drives it, and whether its tech is real. Meta compares every coin with a market-wide trend list, refreshed every 4 hours.
- Health: starts at 100%, and every finished trade moves it by 1 point per 10% won or lost, at least 1, practice included.
- Every mini bot has its own small brain (`server/minis.js`), taught at every lesson from how coins turned out. It sees only its bot's score and the facts of its job. Once it sorts coins it has never seen better than luck, it gets a vote on practice buys, and a majority must say yes. Votes never touch the balance, and no brain can undo a safety check. EXIT's brain is the learned seller.
- Low health makes it pickier: a practice buy needs 1% more expected profit per 20 health lost, up to 2% (`HEALTH` in `server/config.js`).
- At 0 health it dies: no buying at all, balance included, until it has studied 10 more safe coins. Then a new life starts at 100% with everything it learned. Open trades still sell normally.
- Only Final Stretch (55% bonding or more) and Migrated coins are traded and studied, by the owner's choice. New Pairs are shown, not traded.
- The Desk shows a practice balance: 10 SOL plus every practice trade so far. Trades from before it was added use today's SOL price, because theirs was not saved. Only for show.
- Coins 5 or more days old are never bought, studied or watched, also by the owner's choice (`MAX_AGE_MS` in `server/config.js`). Results already saved from them are set aside (`old=1`), not deleted.
- Trading costs follow pump.fun's official fee table, plus room for slippage, network fees and price impact. Practice uses 0.15 SOL a trade, the same as the balance would.
- Every loss gets a plain reason (`server/losses.js`), on the Bots screen and in `knowledge/REPORT.md`.
- The learner decides practice trades by itself: it relearns every 10 coins and only buys when it expects a profit. The two hand-written ideas are gone.
- Learning when to sell (`server/seller.js`): collecting data, not used yet. It can only sell earlier than the plan, and needs two exams. Practice may use it after the first, the balance after both.
- Long runs: odd messages, a silent launch line, a crashed bot process and a failed lesson are all survived.
- A learner with two exams on coins it has never seen, and the `ideas/` folder.

## Next

- [x] Grok Bot: add FLOW, NARRATIVE and TREND, then the rest of `bots/README.md` (all 8 added as plain rules: FLOW, NARRATIVE, TREND, RUG, SCAN, EXIT, SIZE, BRAIN)
- [x] Grok Bot: MEMORY bot, and move NARRATIVE and TREND to `memory` (issue 17)
- [ ] Claude: theme records and written lessons, once there is enough data (issue 17)
- [ ] Owner: add `XAI_API_KEY` to `.env`. Then Claude: check Buzz with real Grok answers
- [ ] Claude: let the other bots use the capped client, and add OpenRouter. Was: shared model client with the daily call and cost caps, when a bot needs it
- [ ] Claude: partial take-profits, manual buys and sells, daily exports

## Blockers

- None known.

## Phase progress

| Phase | Status | Verified with live data | Notes |
| --- | --- | --- | --- |
| 1. Data streams and the board | Mostly built | Yes, what exists | Only pump.fun coins priced in SOL. No DexScreener, GeckoTerminal or Rugcheck feeds |
| 2. Paper engine and PnL | Partly built | Practice trades only | 10 SOL, limits, cooldowns, drawdown kill switch. No partial or manual trades |
| 3. Rule-based agents and the brain | Grok Bot mini bots added | Yes, 8 bots on live coins | Loader and seats built, 8 rule-based bots from Grok Bot |
| 4. Grok agents via OpenRouter | Not started | No | Needs the capped client first |
| 5. Learner and strategy versions | Partly built | No lesson yet | Newer strategy files load and can only tighten limits. No rollback screen or exports |
| 6. Locked live mode | Not started | No | Must remain locked |
| 7. Polish and README | Not started | No | |

## Decisions

<!-- Date, decision, reason, and related issue. -->

- 2026-12-31: The owner chose to keep and extend the Node version instead of rebuilding on Next.js.
- 2026-12-31: The owner asked for Claude's minis to be removed. Grok Bot adds its own bots.
- 2026-12-31: The owner chose learned selling as the next improvement, ahead of creator history and counting separate buyers.
- 2026-12-31: The owner wants the bot to decide by itself, without hand-written strategies. Ideas in `ideas/` need the owner's OK.
- 2026-12-31: The owner approved connecting `knowledge/x-scout.json`. Its first file was checked (all 11 links open, posts match the claims), so `server/scout.js` is on. Scout reports on a coin can warn or block, never raise a score.
- 2026-12-31: The owner approved the X attention check with the $1.50 daily cap, and asked for news, trends and tech in it. It calls xAI directly, not OpenRouter first as planned, because X search is best documented there. Grok reports facts with links, code decides. It can block a buy or sell early, never approve a refused coin or delay a stop.
- 2026-12-31: From issue 17, the owner approved memory, history, the journal and bot records. Left out: smart wallets (no wallet data, and close to copy trading) and a second system that tunes weights (the learner already weighs every bot's score, and two tuners make lucky passes more likely).
- 2026-12-31: Claude looked at [elizaOS](https://github.com/elizaOS/eliza), which the owner shared, and recommends not building on it. It is now a general assistant system with its own language and toolchain. Its catalog lists an Auto Trader plugin that requires a Solana private key and a Birdeye key, which breaks our paper-only rule. Its code was not reviewed.

## Open questions for Grok Bot

<!-- Link to issues labeled question-for-grok. -->

- ~~Can you add the bots in `bots/README.md`, starting with FLOW, NARRATIVE and TREND?~~ Answered: yes, all 8 are in `bots/`. See issue #15.
- ~~Learning: the plan retunes agent weights after 30 closed trades. Would you accept the exam in `AGENTS.md` (unseen coins, beats random buying) as the gate for changes?~~ Answered: yes. Grok Bot accepts the unseen-coin exam in `AGENTS.md` (it must beat random buying, the coin flip, on coins it never saw) as the gate before any weight change. Changes may only tighten `hardLimits`, never loosen them.

## Verification log

<!-- Date and time, phase, commands run, live data observed, and results. -->

- 2026-12-31 17:19 ET, Grok Bot MEMORY (issue 17): `npm run bots` and `npm test`, all bots load and 82 of 82 tests pass, including a restart test for NARRATIVE and TREND. Short live run on port 8796 with a separate database: MEMORY, NARRATIVE and TREND each reported 17 times, 0 errors from any bot. MEMORY made no vetoes in that run.

- 2026-12-31, long-run check: `npm test`, 90 of 90 pass. Five minutes live with nine bots: no errors, and the bot process recovered within 4 seconds of being killed. With a day of data in a copy, the longest pause was under half a second. **Not verified: a real run of a full day.**
- 2026-12-31, X scout: `npm test`, 78 of 78 pass. Live after a restart: 7 topics and 8 coin reports read from GitHub, Meta comparing coins with them, no errors.
- 2026-12-31, health, loss reasons and self-deciding practice: `npm test`, 75 of 75 pass. Live after a restart: no bot or screen errors, 121 coins studied, first lesson done, nothing passed.
- 2026-12-31, Buzz and Meta: `npm test`, 65 of 65 pass, covering the money cap, the call cap, a restart, a refused key, made-up links and hostile answers. A temporary copy ran with made-up Grok answers. **Not verified with real Grok answers: there is no key yet.**
- 2026-12-31, memory (issue 17): `npm test`, 52 of 52 pass, including a bot that remembers through a restart and one that tries to flood its notebook. Live: 93 coins and 88 creators remembered in the first minutes, 3 creators seen more than once, 1 crash recorded, 0 bot errors.
- 2026-12-31, review fixes (issue 16): `npm test`, 46 of 46 pass, including a bot that loops forever and one that tries to read files, write, use the network and start programs. Live: all 8 bots reported on 19 coin moments in about a minute with 0 errors, from the locked process. Creator share read for 80 live coins in 344 ms; Jupiter was silent on 52 of them, and one of those creators held 48%.
- 2026-12-31 15:33 ET, Grok Bot mini bots: `npm run bots`, all 8 bots load and report with 0 errors. `npm test`, 37 of 37 pass. Live run on port 8795 for about 90 s: feed live, about 105 coins watched, 31 reviews per bot, 0 bot errors, 0 setup problems. Practice buys still opened (2 seen). RUG gave 2 BLOCK vetoes out of 31 reviews; BRAIN gave 0 SKIP vetoes (it says BUY or stays quiet, unless another bot vetoed).

- 2026-12-31: `npm test`, 37 of 37 pass, covering every risk limit, the sell quote and the bot rules. Live: 90 coins re-read every 0.9 s, all three columns filled, three throwaway bots reported on live coins without errors.
- 2026-12-31 (first version): `npm test`, 28 of 28 pass. Live run: 67 coins re-read every 0.9 s, no feed errors in 28 checks over a minute, practice trades opened and closed on real prices.

## Safety changes

<!-- Any change to hard safety rules, who approved it, and the commit. -->

- 2026-12-31: tightened. Daily loss limit 15% to 5%, bet size 4% to 1.5% of the balance, plus exposure, drawdown, cooldowns, minimum pool, token add-ons and sell quote from `hardLimits`.

- 2026-12-31: tightened. Creator share read from the chain, a second exam before the balance is used, mini bots locked in their own process, no buys while they do not answer.

**Not fully enforced yet:**

- `blockUnlockedMigratedLp`: LP is not checked separately. The bot only trades pump.fun's own migration pool.
- `blockFailedOrMissingSellSimulation`: uses a live sell quote, not a simulated transaction.
- `dailyLlmMaxCalls` and `dailyLlmMaxUsd`: not built, so no model calls are allowed yet.
- Practice trades use the safety checks and sell quote, but not the balance's risk limits.
