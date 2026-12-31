# Product Plan

## 1. Summary

Build a fast Solana memecoin trading terminal and an autonomous, self-improving trading bot. The terminal streams live tokens in three columns. A team of AI agents checks each candidate for rugs, momentum, narrative, and social trends, and one central brain decides whether to buy, skip, or sell.

The app is **paper trading only** for now. It must run fully with no API keys and no wallet. Omar wants a brand-new UI designed by Claude. This document specifies functionality only and leaves visual design to Claude. The app should work well on desktop and remain usable on a phone.

## 2. Tech stack

- **Web:** Next.js (App Router), TypeScript, and Tailwind CSS.
- **Worker:** a separate Node process that runs 24/7, independent of whether a browser is open. It owns data ingestion, agent evaluation, trading, and learning.
- **Database:** SQLite through Prisma or Drizzle. Store coins, price and market snapshots, signals, agent reports, decisions, orders, fills, positions, equity snapshots, settings, LLM usage, and strategy versions. Use WAL mode and migrations.
- **Realtime:** WebSocket or SSE from the server to the UI for coin updates, agent reports, trades, and status.
- **Runtime:** Node 20 or newer.
- **Startup:** one command, `npm run dev`, starts both the web app and the worker after `npm install`. Also provide a production start command for both processes.
- **Config:** `.env` for local secrets and `.env.example` with placeholders. The starter strategy is `strategy/strategy.v1.json`.

Suggested layout (Claude may adjust it and should record the final structure here):

```text
src/app/          Next.js pages and API routes
src/components/   UI
src/worker/       24/7 worker entry point
src/lib/data/     data source adapters and normalization
src/lib/agents/   one module per agent
src/lib/trading/  paper engine, risk gates, exits
src/lib/db/       database schema and access
src/lib/learning/ learner and strategy versions
strategy/         versioned strategy configs
docs/             planning, status, and decisions
```

The worker must recover open positions and the kill-switch state after a restart. Run only one worker against a given database.

## 3. Live token board

Three live columns:

1. **New Pairs:** freshly created pump.fun and other Solana launchpad tokens.
2. **Final Stretch:** tokens whose bonding curve is roughly 55% to 99% complete. Show the bonding percentage and a progress bar.
3. **Migrated:** tokens that graduated to PumpSwap, Raydium, or Meteora.

Move a coin between columns as its state changes. Identify coins by contract address (mint), never by name or ticker, because copycat tokens are common.

### Card fields

- Image, name, and ticker
- Contract address, shortened, with a copy button for the full address
- Age since creation
- Market cap, liquidity, and volume
- Holder count
- Buy and sell counts
- Bonding percentage
- Dev holding percentage and top-10 holder percentage (exclude bonding curve and liquidity pool accounts from top-10 holder calculations, and label that convention)
- Socials: X, website, and Telegram
- Rug score and narrative score
- Links to DexScreener, pump.fun, and Solscan
- A quick paper-buy button with a configurable SOL amount

Show missing or not-yet-loaded data as unknown, not as zero. Mark stale data.

### Per-column controls

- Search by name, ticker, or contract address
- Filters: minimum and maximum market cap, minimum liquidity, minimum holders, minimum volume, maximum top-10 %, maximum dev %, age range, has socials, and hide rugs
- Sort by newest, market cap, liquidity, volume, bonding %, holder count, rug score, or narrative score
- Persist each column's filters and sort order

### Coin detail panel

- Price chart with volume, where data allows, and markers for paper entries and exits
- Full token and safety information, including any hard-block reasons
- Each agent's latest score, verdict, evidence, and confidence
- Manual paper Buy and Sell with SOL presets for buys and percentage presets for sells (for example 25%, 50%, 100%)
- Manual trades go through the same hard safety checks as automatic trades

## 4. Data sources

Prefer free public sources and streaming data:

| Source | Use |
| --- | --- |
| PumpPortal websocket | New token creation, trades, and migrations |
| pump.fun API | Token metadata, socials, and bonding-curve state |
| Solana RPC | On-chain bonding curves, mint and freeze authority, holders, and Token-2022 extensions |
| DexScreener | Pair data, price, liquidity, volume, and migrated pools |
| GeckoTerminal | Pool data and OHLCV candles for charts |
| Jupiter | Price and swap quotes, including sell simulations |
| Rugcheck | Rug reports, LP status, and insider clusters |

Requirements:

- Put each source behind an adapter and normalize everything into shared types.
- Apply per-source rate limiting, request queuing, caching, and batching. Respect HTTP 429 and `Retry-After`.
- Retry transient failures with exponential backoff and jitter. Use timeouts.
- Reconnect websockets automatically and restore subscriptions. Backfill missed tokens and migrations after reconnecting.
- Show connection health for each source and mark data as stale when a source fails.
- Deduplicate events and prune old inactive tokens from memory while keeping traded coins' history.
- Bonding-curve progress should come from on-chain reads where possible, with API data as a supplement.
- Check each provider's current endpoints, terms, and limits during implementation. Some PumpPortal subscriptions may have access requirements; fall back to other sources if a stream is unavailable.
- Paper trading can use a free public Solana RPC endpoint or an optional RPC URL for read-only data. No private key is needed.

## 5. Agents

See [`docs/AGENTS.md`](AGENTS.md). Add a Brain screen that shows all agents, their latest reports, and their reasoning live around the central brain.

## 6. Paper trading engine

- Paper mode is the default on every fresh install and every new deployment.
- Starting balance is 10 SOL, configurable.
- Fill from live quotes: Jupiter quotes for migrated tokens, and on-chain bonding-curve calculations or Jupiter quotes for bonding-curve tokens.
- Simulate latency (default 800 ms) by fetching the execution quote after the delay, rather than filling at the price seen when the decision was made.
- Account for price impact, extra slippage, platform or DEX fees, network fees, and priority fees. Do not double-count fees that a quote already includes.
- Reject fills when slippage exceeds the limit, or simulate realistic partial fills and failed transactions. Record failed attempts and their fees.
- Support partial sells and use consistent average-cost accounting.
- Prevent duplicate orders for the same decision. Apply fills atomically in a database transaction.
- Do not trade on stale prices. If an exit cannot be filled, keep the position open, retry with backoff, and show the failure.
- Save the decision rationale, agent reports, strategy version, quote, and all costs with every trade.
- Resetting the paper account requires confirmation and archives the previous run instead of erasing it.

## 7. Locked live mode

- Live mode is off and locked by default. Build it in Phase 6; do not enable it for the 14-day challenge.
- Use the Jupiter swap API for migrated tokens and the PumpPortal trade API for bonding-curve tokens. Prefer local signing so the private key is never sent to another service.
- Read `SOLANA_PRIVATE_KEY` and `SOLANA_RPC_URL` only from environment variables. Never log, store in the database, or expose the private key.
- Arming requires both variables and Omar typing exactly `ENABLE LIVE` in Settings. Live state does not persist as armed across restarts.
- Return live mode to locked state when the kill switch is triggered or Omar switches back to paper.
- The same hard limits and rug blocks apply to live and paper trading.
- Keep live and paper balances, positions, and stats completely separate.

## 8. Risk and exits

Enforce these in one deterministic risk gate that every order passes through, including manual orders:

- Maximum SOL per trade, maximum position size relative to equity, and maximum total exposure
- Maximum open positions
- Daily loss limit, which stops new buys for the rest of the day
- Maximum-drawdown kill switch, which stops new buys until Omar reviews and manually resets it
- Cooldowns between trades, per token after a trade, and longer cooldowns after a stop-loss
- Maximum slippage and maximum price age
- Rug hard-blocks described in `docs/AGENTS.md`

Exits run continuously in the worker:

- Take-profit, including partial take-profits
- Stop-loss
- Trailing stop after an activation gain
- Time stop when a position has not moved enough, plus an absolute maximum hold time
- Emergency exit when a held token develops a hard rug flag

A big, always-visible **kill switch** immediately stops all new buys and cancels pending buy orders. It persists across restarts. Offer a separate confirmed action to sell all open positions. Risk-reducing sells must remain possible while the kill switch is active.

The starter values are in `strategy/strategy.v1.json`. They are starting hypotheses and should be evaluated, not treated as proven settings.

## 9. PnL dashboard and 14-day challenge

Display:

- Equity curve over time
- Cash balance, open position value, and total equity
- Realized and unrealized PnL, in SOL and USD
- Win rate, average win, and average loss
- Profit factor
- Maximum drawdown
- Per-agent attribution: for each agent, compare outcomes when its score was high versus low, and show results grouped by that agent's contribution
- Trade log with entry, exit, costs, exit reason, strategy version, and written rationale
- LLM spend and call counts
- **Day N of 14** progress, compared with the starting balance

Track paper and live separately. All stats must include fees, slippage, and failed-trade costs. Value open positions at an estimated executable sell value. Report losing and unsellable positions honestly. If a metric is undefined, such as profit factor with no losses, show that it is unavailable. Never use future data when evaluating a past decision.

## 10. Settings

- API key status: show only **set** or **not set**, never the values
- Model per agent, defaulting to the global Grok model
- Daily Grok caps for call count and dollar spend, plus current usage
- Risk limits and cooldowns
- Strategy thresholds and agent weights
- Column filters and quick-buy amounts
- Paper starting balance and execution assumptions
- Mode toggle, with live mode locked as described above
- Strategy version history and rollback

Tightening a safety limit in Settings is allowed. Loosening one requires an explicit confirmation from Omar and an audit log entry. Settings, trading, export, and kill-switch endpoints must be protected from unauthorized access: bind to localhost by default, and require authentication before exposing the app beyond the local machine.

## 11. Performance

- Virtualize each board column so hundreds of cards stay responsive.
- Each column scrolls independently.
- Batch UI updates and send incremental changes instead of resending the full board.
- Keep heavy work in the worker and outside the browser render path.
- Cache metadata and images, and limit concurrent metadata requests.

## 12. Done criteria

- [ ] `npm install` and `npm run dev` start the app with no API keys.
- [ ] The board streams real New Pairs, Final Stretch, and Migrated coins, and reconnects after data-source failures.
- [ ] Search, filters, sorting, quick paper-buy, and the coin detail panel work.
- [ ] All agents score coins and show their reasoning.
- [ ] The bot opens and closes paper trades on its own, with saved rationales.
- [ ] The PnL dashboard updates and includes all trading costs.
- [ ] Setting `OPENROUTER_API_KEY` turns on Grok agents, within daily call and dollar caps. Without it, rule-based agents keep the app working.
- [ ] The learner logs outcomes and creates versioned strategy changes that can be rolled back.
- [ ] Hard safety rules and the kill switch work and are covered by tests.
- [ ] Daily exports are available for the 14-day review.
- [ ] Live mode exists but remains locked and off.
- [ ] The README explains setup, environment variables, and how to run the 14-day paper challenge.
- [ ] No secrets are committed.
