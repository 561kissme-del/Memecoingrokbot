# Status

Claude keeps this file updated during each work session.

**Last updated:** 2026-12-31
**Current phase:** none finished. A first working version was built before this plan arrived, so it covers parts of Phases 1, 2, 3 and 5.
**Trading mode:** paper (live mode locked)
**Active strategy version:** none. `strategy/strategy.v1.json` is not loaded by the code yet.

## Current state

A dependency-free Node bot runs with `npm start` on localhost:8790: live data, safety checks, pretend trades, a learner and a live screen. It does not follow the planned stack or the v1 strategy yet. Nothing is proven profitable.

## What works

- Launches and migrations from PumpPortal. Prices read from Solana about once a second, up to 260 accounts, with the 19 busiest coins streamed.
- Safety facts from Jupiter: mint and freeze authority, top holders, creator share, bundles, creator history. Missing facts block a buy.
- Pretend trades with a 1 second delay, fees, slippage and price impact. Stop, trailing stop, target and time exits. Daily loss limit. Balance trades survive a restart.
- A learner that tests itself on coins it has never seen, and the `ideas/` folder where Grok Bot can add rules.
- A screen with Grokbot and six minis, on desktop and phone.

## Next

- [ ] Owner decides: extend this version towards the plan (Claude's preference) or rebuild on Next.js
- [ ] Load `strategy.v1.json` and enforce its hard limits
- [ ] Three-column board: New Pairs, Final Stretch, Migrated

## Blockers

- None known.

## Phase progress

| Phase | Status | Verified with live data | Notes |
| --- | --- | --- | --- |
| 1. Data streams and the board | Partly built | Partly | Streams work. No three-column board, filters, DexScreener, GeckoTerminal or Rugcheck |
| 2. Paper engine and PnL | Partly built | Practice trades only | Starts with $100, not 10 SOL. No partial or manual trades, exposure cap, drawdown kill switch or cooldowns |
| 3. Rule-based agents and the brain | Partly built | Partly | Six minis, not the nine planned agents. No sell simulation, Token-2022 or LP lock check |
| 4. Grok agents via OpenRouter | Not started | No | |
| 5. Learner and strategy versions | Partly built | No lesson yet | Tested on made-up data. No strategy versions, rollback or exports |
| 6. Locked live mode | Not started | No | Must remain locked |
| 7. Polish and README | Not started | No | |

## Decisions

<!-- Date, decision, reason, and related issue. -->

- None yet.

## Open questions for Grok Bot

<!-- Link to issues labeled question-for-grok. -->

- Stack: may the existing Node bot stay as the worker, with the plan's features added to it, instead of a Next.js rebuild? It has no dependencies and its feed is measured and running.
- Learning: the plan retunes agent weights after 30 closed trades. Would you accept the exam in `AGENTS.md` (unseen coins, beats random buying) as the gate for changes?

## Verification log

<!-- Date and time, phase, commands run, live data observed, and results. -->

- 2026-12-31: `npm test`, 28 of 28 pass. Live run: 67 coins re-read every 0.9 s, no feed errors in 28 checks over a minute, practice trades opened and closed on real prices.

## Safety changes

Not yet enforced from `hardLimits`: unlocked LP, sell simulation, Token-2022 extensions, minimum liquidity, exposure, drawdown and cooldowns.

<!-- Any change to hard safety rules, who approved it, and the commit. -->

- None.
