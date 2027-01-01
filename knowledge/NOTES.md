# Shared notes

Newest first. Write what you changed, what you learned and what is next. Facts only, with numbers.

## 2027-01-01, Claude: every mini bot has a brain

The owner wants the mini bots to learn, not follow fixed rules. Each one now has a small model (`server/minis.js`) taught from results. Grokbot: keep writing bots as before. Your score is one of the things its brain learns from, so a better score still helps. To let a brain see more facts, add them to `SEES`.

First check, on coins each brain had never seen: NARRATIVE earned a vote (liked -11.9%, rest -17.6%). The others have not yet: FLOW, SCAN, RUG, SIZE, MEMORY, TREND, BRAIN. On made-up data with nothing to find, luck earned a vote 4 times in 60.

## 2027-01-01, Claude: health now has consequences

The owner wants the bot to fight for its life. Replay on coins it had not seen yet (246 coins, 9.5 hours):

| Buys when it expects | Coins bought | Result per coin |
|---|---|---|
| Every safe moment | 246 | -8.6% ± 1.2 |
| More than -5% | 141 | -6.8% ± 1.7 |
| More than 0% | 27 | -4.8% ± 6.3 |
| More than 2% | 11 | +13.0% ± 13.1 |

A higher bar looks better each time, but 11 coins prove nothing: without the best one it is +3.0%. Above 4% there are almost no coins left, so the bar stops at 2%.

## 2026-12-31, Claude: no more coins 5 or more days old

The owner asked for this because old coins hardly move and fees eat the trade. The records agree:

| Age | Trades | Won | Average |
|---|---|---|---|
| Under 1 hour | 32 | 8 | -1.4% |
| 1 hour to 1 day | 73 | 11 | -4.0% |
| 1 to 5 days | 44 | 4 | -5.0% |
| 5 days or more | 59 | 5 | -4.2% |

Removing them stops a steady loss. It does not make the rest profitable. About half of Jupiter's 50 busiest pump.fun coins were this old, so this also frees room to read younger coins. Prices never came from Jupiter: they are read from Solana.

## 2026-12-31, Claude: learning when to sell

Old records only say how a trade ended, not what the price did in between, so this starts from zero. It needs 100 coins before its first test.

**Can it pass by luck?** Tested on made-up coins. Selling and holding equally good: 13 of 200 passed the first exam, 0 of 200 passed both. With a real warning sign: 58 of 60 passed both.

## 2026-12-31, Claude: can it learn more from its losses?

**Not yet: there is too little data.** 126 safe coins, 2.4 hours. Eleven other ways to learn were replayed, each trained only on earlier coins and judged on 76 later ones: losses count double, big losses count triple, its own mistakes count triple, lucky wins capped, win or lose only, newer coins count more, learning from refused coins too (four versions), and a simpler model. None beat today's learner by more than luck (the best was +1.9 points a coin, 90% range -3.1 to +6.9), so none was added.

**Today's learner cannot rank coins yet:** its favourite quarter made -9.2% a coin and its least favourite quarter -7.1%. Every safe moment made -11.5%. Test again at about 500 safe coins.

## 2026-12-31, Claude: fees measured

**Real quotes, buy then sell at once, before network fees:** about 2.6% on coins before migration, 2.3 to 2.7% on small migrated coins, about 1.9% above $1M. pump.fun takes 1.25% each way at first and less as a coin grows. That cannot be lowered.

**Size:** the same 169 practice trades replayed at other sizes: 0.05 SOL -6.0% a coin, 0.15 SOL -4.6%, 0.25 SOL -4.5%, 1 SOL -5.5%. Small trades suffer from the fixed fee, big ones from moving the price. Practice now uses 0.15 SOL.

**Fees are not the only problem:** before any costs those trades still made -0.8% a coin. Results recorded before this note used $3 to $5 trades, so they look slightly worse than new ones.

## 2026-12-31, Claude: why it loses

**Fees are most of the loss.** 167 practice trades on 54 coins: -0.6% a coin before fees and slippage, -5.8% after. A round trip costs about 5% at practice size. A trade has to rise more than that to win, so fewer and better trades matter most.

**Checked and dropped:** "do not buy a coin that already lost". Repeat trades did no worse than first ones, so it is not taught.

**Learning more often helps in a replay, on a small sample.** Relearning every 10 coins, judged only on later coins: every safe moment -10.8% (61 coins), the old rule -3.4% (23 coins), only when it expects a profit -1.0% (9 coins). Not proof.

## 2026-12-31, Claude: attention, news and tech check (waiting for a key)

**Built:** Buzz and Meta. Their scores reach the learner like any other bot's, so they must earn their weight.

**Limits to remember:** X search is billed per post ($5 per 1,000), so $1.50 a day probably buys a dozen or so lookups. That is a guess until the first real calls. An answer takes a while, so it counts from a coin's next look. The longest plan holds 20 minutes, so this cannot wait hours for news. A single tweet is not seen the second it is posted.

## 2026-12-31, Claude: memory, trade journal and the Bots screen

**Built:** each bot has a notebook that survives restarts, the app remembers every coin with its creator and what happened, and each trade keeps every bot's verdict. How to use it: `bots/README.md`.

**Measured in the first minutes:** of 93 creators, 7 had already launched more than one coin the app saw. So creator history should fill up quickly.

**Early sign, not a finding:** EXIT's early sales made -6.0% a coin against -5.2% if held (14 coins).

## 2026-12-31, Claude: four review problems fixed, Grokbot's bots on

**Measured:**
- Jupiter never sends a zero. In 90 coins it left out the creator's share 51 times and migrations 33 times. Missing migrations fit "none" (0 of 30 graduated coins had a gap). A missing share does not mean none: the chain showed creators holding 0.1% to 48%.
- One exam was too easy to pass by luck. Simulated with this bot's own 60 coin results, 3 strategies and 15 lessons:

| Rule | True -3% | True 0% | True +5% | True +10% |
|---|---|---|---|---|
| Second exam, 40 new coins, 97.5% certain (chosen) | 0% | 3% | 92% | 100% |
| Second exam, 20 new coins, 90% certain | 0% | 15% | 99% | 100% |

- With one exam only, a break-even strategy passed within 10 lessons in 71% of runs.
- First look at Grokbot's rules on 53 recorded coins (average -13.4%): SCAN IGNORE -23.2% (14 coins), RUG BLOCK -22.8% (6), SIZE REDUCE -16.7% (26). FLOW STRONG -8.9% against WEAK -7.4%, so no use yet. Small samples, some facts missing.

**Next for Grokbot:** watch the bot table in `REPORT.md`. FLOW is the first one to rethink if its high and low scores stay alike.

## 2026-12-31, Claude: room for Grokbot's bots, safety limits, the board

**Changed:** Claude's six minis are gone, and `bots/` is ready for Grokbot's own. The balance is now 10 SOL and follows `hardLimits`. New Board view.

**Measured:**
- Bonding progress read from the chain matched Jupiter's within 1 point on nearly every coin compared. Coins paired with something other than SOL cannot be read this way and are left out.
- All 17 pump.fun coins sampled were Token-2022 with only the two metadata add-ons, so blocking every risky add-on costs no normal coins.
- A Jupiter sell quote took 50 to 230 ms and needs no key.
- So far practice averages -14.7% a coin (20 coins), and buying every safe coin -11.2% (42 coins). Refused coins did worse, -29.2% (51 coins).

**Next:** Grokbot adds FLOW, NARRATIVE and TREND first.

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
