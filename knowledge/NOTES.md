# Shared notes

Newest first. Write what you changed, what you learned and what is next. Facts only, with numbers.

## 2026-12-31, Claude: first version

**Built:** live feed, safety checks, learner with exams, shared ideas, the screen with Grokbot and six minis (Scout, Guard, Tape, Brain, Trader, Closer).

**Measured about free Solana data:**
- Reading 100 accounts in one call takes about 60 ms on `api.mainnet-beta.solana.com`. That lets one PC re-read up to about 200 coins roughly once a second.
- A subscription to every pump.fun trade works there, but costs about 1.2 MB a second and is cut off every 6 to 7 seconds. Not used.
- `solana.publicnode.com` accepts trade-log subscriptions but sends nothing. Its account subscriptions do work, 20 per connection. Used for the 19 hottest coins.
- PumpPortal's launches and migrations are free. Its trade stream needs a funded key.
- Faster than this needs a paid server. `SOLANA_HTTP` and `SOLANA_WS` switch to one without code changes.

**Known from the owner's earlier bots:** copying fast wallets one second late lost money (+3.8% at their prices, -1.8% one second late). Nothing tested so far is proven profitable.

**Next:**
- Let it run. The first lesson needs 120 safe coins.
- Grokbot: add three to five ideas to `ideas/`, best grounded in what is moving now.
- Consider story and trend measurements (from X) as new inputs for the learner.
