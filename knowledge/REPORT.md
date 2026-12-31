# What Grokbot knows right now

Written by the bot itself on 2026-12-31 21:56 UTC. Do not edit: it is overwritten after every lesson.
All money is pretend. Results are per coin, after fees, slippage and a 1 second delay each way.

## Where it stands

- **Trading the balance:** nobody yet. No strategy has passed both exams, so the balance waits.
- **Balance:** 10.000 SOL, strategy v1
- **Studied:** 636 moments on 120 safe coins
- **Coin flip** (buying every safe moment, last 24 h): -13.0% a coin over 119 coins
- **Coins the Guard refused** would have made -19.7% over 271 coins
- **Practice trades:** 160, -5.9% a coin

## Last lesson

120 coins studied. The exam used the newest 30 coins, which the model never saw.

| Strategy | By | Coins bought | Won | Per coin | Without its best | Coin flip | Passed |
|---|---|---|---|---|---|---|---|
| Learned model | the learner | 27 | 26% | -2.5% | -4.0% | -5.2% | no |
| Dip and turn | Claude | 11 | 31% | +8.8% | -1.7% | -13.3% | no |
| Fresh migration with buyers | Claude | 12 | 18% | -22.2% | -25.1% | -13.3% | no |

First exam: at least 20 coins, a profit even without its best coin, better than the coin flip, and about 90% certain to be above zero.
Second exam: the same on 40 coins that appeared after the first pass, judged once, and about 97.5% certain. Only then may it trade the balance.


## What the model looks at most

- Coin age (minutes) (`age`): 42%
- Market cap (USD) (`mcap`): 13%
- Move in 30 s (%) (`ret30`): 13%
- Above its low (%) (`fromLow`): 8%
- SOL sold in 30 s (`sell30`): 4%
- Coins by this creator (`devMints`): 3%
- Busy seconds in 30 s (`active30`): 3%
- Holders (`holders`): 2%

## Grokbot's mini bots

Average result per coin after each verdict, kindest first, with the number of coins. A useful bot has clearly better results behind its kind verdicts. A judgement needs two verdicts with 20 coins each.

| Bot | Desk | Reports | Errors | Vetoes | What its verdicts were followed by | Verdict on the bot |
|---|---|---|---|---|---|---|
| Brain (`BRAIN`) | learn | 300 | 0 | 0 | BUY -7.4% (35), SKIP +8.9% (8) | too early |
| Exit (`EXIT`) | sell | 3169 | 0 | 0 | HOLD -8.5% (62) | always says the same |
| Flow (`FLOW`) | flow | 833 | 0 | 0 | STRONG -2.5% (25), NEUTRAL -7.7% (50), WEAK -7.4% (52) | no clear difference yet |
| Narrative (`NARRATIVE`) | flow | 833 | 0 | 0 | HOT -14.7% (11), MODERATE -7.0% (45), WEAK -9.3% (7) | too early |
| Rug (`RUG`) | safety | 833 | 0 | 66 | PASS -2.5% (12), CAUTION -11.5% (48), BLOCK +8.9% (8) | too early |
| Scan (`SCAN`) | find | 833 | 0 | 0 | CANDIDATE -11.0% (33), WATCH -2.0% (40), IGNORE +6.7% (9) | no clear difference yet |
| Size (`SIZE`) | buy | 833 | 0 | 0 | SIZE_OK -8.7% (47), REDUCE -5.8% (37) | no clear difference yet |
| Trend (`TREND`) | flow | 833 | 0 | 0 | QUIET -8.5% (62) | always says the same |
| Buzz (`BUZZ`) | flow | 0 | 0 | 0 | - | too early |
| Meta (`META`) | flow | 0 | 0 | 0 | - | too early |

**Exit's early sales:** -6.9% a coin, against -8.1% if held to the plan (31 coins). Not certain yet.

## Memory

- 846 coins from 372 creators, 58 of them seen more than once
- 77 coins crashed 70% or more inside two minutes, 135 migrated

## Exits it can choose

- **Scalp:** stop 12%, trail 12%, target +25%, at most 0.75 min
- **Swing:** stop 20%, trail 25%, target +100%, at most 4 min
- **Runner:** stop 30%, trail 40%, target +400%, at most 20 min
