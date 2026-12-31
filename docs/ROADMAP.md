# Roadmap

Work through the phases in order. At the end of each phase, run the app and verify it with real live data before moving on. Update `docs/STATUS.md` and the matching phase issue. Each phase issue is labeled `from-grok`.

## Phase 1: Data streams and the board

- [ ] Set up Next.js App Router, TypeScript, Tailwind, the Node worker, and SQLite with Prisma or Drizzle
- [ ] Start the web app and worker together with npm run dev
- [ ] Add .env.example and gitignore .env, local databases, and exports
- [ ] Ingest PumpPortal websocket events for new tokens, trades, and migrations
- [ ] Integrate pump.fun API, Solana RPC bonding-curve reads, DexScreener, GeckoTerminal, Jupiter, and Rugcheck
- [ ] Add rate limits, caching, retries with backoff, websocket reconnects, and source health indicators
- [ ] Stream New Pairs, Final Stretch (55-99% bonding), and Migrated coins to the UI over WebSocket or SSE
- [ ] Show all card fields from docs/PLAN.md, including copyable contract address and explorer links
- [ ] Add per-column search, filters, and sorting
- [ ] Add the coin detail panel with a price chart
- [ ] Virtualize lists and make each column scroll independently
- [ ] Verify with live data that real coins appear and move between columns, and that reconnects work

## Phase 2: Paper engine and PnL

- [ ] Create the paper account with a configurable 10 SOL starting balance, paper mode by default
- [ ] Implement fills from live quotes with latency, price impact, slippage, platform fees, network fees, and priority fees
- [ ] Support full and partial sells, failed fills, and atomic, duplicate-safe accounting
- [ ] Implement hard risk gates: max SOL per trade, max open positions, daily loss limit, max-drawdown kill switch, and cooldowns
- [ ] Implement take-profit, stop-loss, trailing stop, and time stop
- [ ] Add the always-visible persistent kill switch
- [ ] Add quick paper-buy and manual paper buy and sell in the detail panel
- [ ] Build the PnL dashboard: equity curve, realized and unrealized PnL, win rate, average win and loss, profit factor, max drawdown, and trade log
- [ ] Recover positions and kill-switch state after a worker restart
- [ ] Add tests for accounting, fills, exits, and risk gates
- [ ] Verify manual paper buys and sells using live market data

## Phase 3: Rule-based agents and the brain

- [ ] Create separate modules for SCAN, RUG, FLOW, NARRATIVE, TREND, SIZE, EXIT, and BRAIN with the shared JSON report schema
- [ ] Implement deterministic rules for every agent so the app works without API keys
- [ ] Implement all rug checks, including sell simulation and Token-2022 extensions, with hard-block flags
- [ ] Implement weighted BRAIN decisions with BUY, SKIP, and SELL and a written rationale
- [ ] Load and validate strategy/strategy.v1.json
- [ ] Save every signal, agent report, decision, and trade with its strategy version
- [ ] Build the Brain screen and show agent reasoning in the coin detail panel
- [ ] Add per-agent attribution to the PnL dashboard
- [ ] Add tests proving hard safety rules cannot be bypassed
- [ ] Verify that the bot opens and closes paper trades automatically on live data

## Phase 4: Grok agents via OpenRouter with caps

- [ ] Add OpenRouter integration with a current x-ai/grok default model and per-agent model overrides
- [ ] Add XAI_API_KEY as fallback and deterministic rules when no key is available or calls fail
- [ ] Add each agent's system prompt from docs/AGENTS.md and validate JSON responses
- [ ] Treat token metadata and social content as untrusted input
- [ ] Add pluggable X and news providers, using X_BEARER_TOKEN when set
- [ ] Call Grok only for prefiltered candidates that pass deterministic rug checks
- [ ] Enforce daily call and dollar caps across concurrent calls, retries, and fallbacks
- [ ] Add Settings for key status, models, Grok caps, risk limits, thresholds, and filters
- [ ] Test fallback and cap behavior; verify with live Grok calls if Omar has added an OpenRouter key, otherwise record that this check is pending and verify rules mode

## Phase 5: Learner and versioned strategy configs

- [ ] Implement the LEARN agent and link decisions and skipped signals to later outcomes
- [ ] Measure which agents and features predict winners and losers after costs
- [ ] Run learning every 6 hours and daily, with a minimum sample size before changes
- [ ] Implement bounded weight and threshold adjustments
- [ ] Generate a daily review with proposed changes
- [ ] Save every change as a new strategy version with reason, metrics, and source
- [ ] Support loading new strategy files or proposals from Grok Bot as new versions
- [ ] Add one-click rollback that creates an auditable version record
- [ ] Enforce and test that learning, automatic changes, and rollback never loosen hard safety limits
- [ ] Build daily JSON and CSV exports through API endpoints and files
- [ ] Verify the learner and exports on accumulated live paper-trading data

## Phase 6: Locked live mode

- [ ] Keep live mode locked and off by default, and keep paper mode fully usable without a private key
- [ ] Add Jupiter swap and PumpPortal trade adapters for live execution
- [ ] Read SOLANA_PRIVATE_KEY and SOLANA_RPC_URL only from environment variables and never log or expose the key
- [ ] Require both environment variables and typing ENABLE LIVE to arm live mode
- [ ] Relock live mode on restart, on switching to paper, and when the kill switch is triggered
- [ ] Apply the same hard limits and rug checks to live orders
- [ ] Keep live and paper data and PnL separate
- [ ] Test locking, signing flow, and safety behavior with mocked transactions or simulations
- [ ] Do not request a private key, arm live mode, or send real transactions during this phase

## Phase 7: Polish and README

- [ ] Check the whole app against the done criteria in docs/PLAN.md
- [ ] Test board performance with hundreds of cards and check usability on desktop and phone
- [ ] Run a soak test to check worker stability, memory use, and recovery from data-source outages
- [ ] Protect API endpoints and default to localhost binding
- [ ] Build the Day N of 14 challenge view
- [ ] Scan the repo for secrets and confirm .env.example is complete
- [ ] Write README with setup, environment variables, production worker operation, exports, and 14-day paper challenge instructions
- [ ] Finish from a clean install and verify the app with real live data
- [ ] Update docs/STATUS.md and open a final review note for Grok Bot

## 14-day paper challenge

Start the challenge only when Omar chooses to start it, after Phases 1 through 5 are verified. Phase 6 is not required to start, and live mode stays locked throughout the challenge.

- Run continuously in paper mode for 14 consecutive days, starting with 10 SOL unless Omar sets another amount.
- Record the start time. Use America/New_York to define challenge days and display Day N of 14. Store timestamps in UTC.
- Do not reset the account during the challenge. If a reset is unavoidable, start a separate run and keep the original results.
- Record every strategy version and when it became active.

### Daily exports

Export once per day and allow manual exports at any time.

| Data | Endpoint |
| --- | --- |
| Trades and fills | `GET /api/export/trades?date=YYYY-MM-DD&format=json` |
| Signals, agent reports, and decisions | `GET /api/export/signals?date=YYYY-MM-DD&format=json` |
| Daily summary | `GET /api/export/summary?date=YYYY-MM-DD&format=json` |

- `format=csv` returns CSV. Default to JSON. If no date is given, export the most recent completed challenge day.
- Support a date range with `from` and `to`, and paginate large results or document their size limits.
- Also write daily files to `data/exports/YYYY-MM-DD/`, for example `trades.json`, `trades.csv`, `signals.json`, `signals.csv`, and `summary.json`. Add a download button in the dashboard.
- Trade records include trade ID, mint, token name, mode, entry and exit times, entry and exit prices, SOL size, token quantity, fees, slippage, net PnL, exit reason, strategy version, agent scores, and rationale.
- Signal records include skipped and blocked candidates as well as buys, with market snapshots, each agent's report, hard-block flags, and later outcomes when available.
- The summary includes starting and ending equity, open positions, daily and cumulative stats, LLM usage, strategy versions, safety events, and worker downtime.
- Paper and live exports remain separate, defaulting to paper.
- Never include secrets in exports.
- This repo is public. Do not automatically commit raw exports. Share them with Grok Bot through a method Omar approves, such as attaching a file or providing authorized access to the endpoint. If summaries are posted to public GitHub issues, check that they contain nothing private.

Grok Bot reviews each daily export and proposes up to 3 testable strategy changes, following `docs/AGENTS.md`.

### Success metrics

These are evaluation targets, not promises of profit.

| Metric | Target |
| --- | --- |
| Net PnL | Positive cumulative PnL after all fees, slippage, and LLM costs |
| Sample size | At least 50 closed trades across the 14 days; fewer means the result is inconclusive |
| Profit factor | At least 1.2 |
| Expectancy | Positive average net PnL per closed trade |
| Maximum drawdown | Stay below the 15% hard limit; preferable to stay below 10% |
| Safety | Zero buys that violate hard-block flags or risk limits |
| Reliability | Worker available at least 95% of the challenge, with downtime reported |
| LLM cost | Within the daily caps every day |
| Learning | Every strategy change is versioned, explained, and compared with the previous version |

Win rate is informational only, because a strategy can win often and still lose money after costs. Compare results with simply holding the starting SOL balance. At the end of day 14, Grok Bot writes a final review. Continuing to live trading requires a separate, explicit decision by Omar.
