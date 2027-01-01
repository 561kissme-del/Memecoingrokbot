# What Grokbot knows right now

Written by the bot itself on 2027-01-01 05:19 UTC. Do not edit: it is overwritten after every lesson.
All money is pretend. Results are per coin, after fees, slippage and a 1 second delay each way.

## Where it stands

- **Trading the balance:** nobody yet. No strategy has passed both exams, so the balance waits.
- **Balance:** 10.000 SOL, strategy v1
- **Studied:** 1831 moments on 307 safe coins
- **Coin flip** (buying every safe moment, last 24 h): -14.8% a coin over 306 coins
- **Coins the Guard refused** would have made -17.5% over 649 coins
- **Practice trades:** 160, -3.1% a coin

## Last lesson

300 coins studied. The exam used the newest 75 coins, which the model never saw.

| Strategy | By | Coins bought | Won | Per coin | Without its best | Coin flip | Passed |
|---|---|---|---|---|---|---|---|
| Learned model | the learner | 16 | 23% | -9.9% | -11.8% | -8.7% | no |

Between exams it relearns every 10 coins, ungraded. Practice follows the newest version, and only when it expects a profit after fees.

First exam: at least 20 coins, a profit even without its best coin, better than the coin flip, and about 90% certain to be above zero.
Second exam: the same on 40 coins that appeared after the first pass, judged once, and about 97.5% certain. Only then may it trade the balance.


## What the model looks at most

- Biggest trade share (`bigTrade`): 27%
- Bots hold (%) (`botPct`): 15%
- Coin age (minutes) (`age`): 11%
- Coins by this creator (`devMints`): 7%
- Top holders (%) (`topPct`): 7%
- Above its low (%) (`fromLow`): 4%
- bot:SCAN (`bot:SCAN`): 4%
- Price wobble (`wobble`): 3%

## Why trades lose

Before fees and slippage +0.2% a coin, after them -4.7%. 189 of 220 trades lost.

| Reason | Trades | Per coin | Share of all losses |
|---|---|---|---|
| Hardly moved, so the fees ate it | 93 | -6.0% | 36% |
| Crashed | 14 | -29.0% | 26% |
| Slid down slowly | 31 | -12.2% | 25% |
| Went up, but less than the fees | 48 | -3.4% | 11% |
| Was up enough to win, then fell back | 3 | -7.8% | 2% |

## Learning when to sell

Not good enough yet, so it is not used. It can only sell earlier than the plan.

Last test, 49 unseen coins: selling its way -3.5% a coin, holding -13.9%, selling everything at one fixed time -3.1%.

## Grokbot's mini bots

Average result per coin after each verdict, kindest first, with the number of coins. A useful bot has clearly better results behind its kind verdicts. A judgement needs two verdicts with 20 coins each.

| Bot | Desk | Reports | Errors | Vetoes | What its verdicts were followed by | Verdict on the bot |
|---|---|---|---|---|---|---|
| Brain (`BRAIN`) | learn | 151 | 0 | 0 | BUY -12.0% (136), SKIP -10.7% (70) | no clear difference yet |
| Exit (`EXIT`) | sell | 435 | 0 | 0 | HOLD -13.7% (263) | always says the same |
| Flow (`FLOW`) | flow | 435 | 0 | 0 | STRONG -9.9% (126), NEUTRAL -13.5% (230), WEAK -7.6% (164) | no clear difference yet |
| Memory (`MEMORY`) | safety | 435 | 0 | 2 | PASS -16.0% (37), UNKNOWN -13.0% (126), CAUTION -9.1% (40), BLOCK -12.6% (15) | no clear difference yet |
| Narrative (`NARRATIVE`) | flow | 435 | 0 | 0 | HOT -17.9% (38), MODERATE -13.4% (196), WEAK -9.6% (41) | no clear difference yet |
| Rug (`RUG`) | safety | 435 | 0 | 25 | PASS -4.8% (64), CAUTION -14.8% (198), BLOCK -10.7% (67) | no clear difference yet |
| Scan (`SCAN`) | find | 435 | 0 | 0 | CANDIDATE -15.3% (196), WATCH -7.3% (170), IGNORE -7.0% (41) | no clear difference yet |
| Size (`SIZE`) | buy | 435 | 0 | 0 | SIZE_OK -10.7% (150), REDUCE -12.4% (229) | no clear difference yet |
| Trend (`TREND`) | flow | 435 | 0 | 0 | TRENDING +13.1% (1), EMERGING -16.0% (3), QUIET -13.7% (261) | too early |
| Buzz (`BUZZ`) | flow | 99 | 0 | 0 | SOME -15.3% (3), QUIET +10.2% (3) | too early |
| Meta (`META`) | flow | 424 | 0 | 0 | RISING -16.2% (4), PEAKING -5.6% (18), NO_TREND -13.5% (200), FADING -17.9% (12) | too early |

**Exit's early sales:** -6.1% a coin, against -9.8% if held to the plan (42 coins). Selling early helps.

## Memory

- 7137 coins from 1706 creators, 312 of them seen more than once
- 747 coins crashed 70% or more inside two minutes, 432 migrated

## Exits it can choose

- **Scalp:** stop 12%, trail 12%, target +25%, at most 0.75 min
- **Swing:** stop 20%, trail 25%, target +100%, at most 4 min
- **Runner:** stop 30%, trail 40%, target +400%, at most 20 min
