# What Grokbot knows right now

Written by the bot itself on 2027-01-01 04:33 UTC. Do not edit: it is overwritten after every lesson.
All money is pretend. Results are per coin, after fees, slippage and a 1 second delay each way.

## Where it stands

- **Trading the balance:** nobody yet. No strategy has passed both exams, so the balance waits.
- **Balance:** 10.000 SOL, strategy v1
- **Studied:** 2050 moments on 348 safe coins
- **Coin flip** (buying every safe moment, last 24 h): -12.8% a coin over 348 coins
- **Coins the Guard refused** would have made -17.1% over 644 coins
- **Practice trades:** 160, -3.2% a coin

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

Before fees and slippage +0.2% a coin, after them -4.7%. 183 of 213 trades lost.

| Reason | Trades | Per coin | Share of all losses |
|---|---|---|---|
| Hardly moved, so the fees ate it | 88 | -6.1% | 36% |
| Crashed | 14 | -29.0% | 27% |
| Slid down slowly | 30 | -12.3% | 25% |
| Went up, but less than the fees | 48 | -3.4% | 11% |
| Was up enough to win, then fell back | 3 | -7.8% | 2% |

## Learning when to sell

Not good enough yet, so it is not used. It can only sell earlier than the plan.

Last test, 49 unseen coins: selling its way -3.5% a coin, holding -13.9%, selling everything at one fixed time -3.1%.

## Grokbot's mini bots

Average result per coin after each verdict, kindest first, with the number of coins. A useful bot has clearly better results behind its kind verdicts. A judgement needs two verdicts with 20 coins each.

| Bot | Desk | Reports | Errors | Vetoes | What its verdicts were followed by | Verdict on the bot |
|---|---|---|---|---|---|---|
| Brain (`BRAIN`) | learn | 2612 | 0 | 0 | BUY -10.0% (162), SKIP -9.4% (68) | no clear difference yet |
| Exit (`EXIT`) | sell | 9273 | 0 | 0 | HOLD -11.8% (297) | always says the same |
| Flow (`FLOW`) | flow | 7254 | 0 | 0 | STRONG -8.5% (142), NEUTRAL -11.9% (260), WEAK -6.7% (194) | no clear difference yet |
| Memory (`MEMORY`) | safety | 7254 | 0 | 114 | PASS -14.8% (36), UNKNOWN -10.1% (163), CAUTION -8.5% (34), BLOCK -12.0% (14) | no clear difference yet |
| Narrative (`NARRATIVE`) | flow | 7254 | 0 | 0 | HOT -14.7% (51), MODERATE -11.6% (213), WEAK -8.2% (44) | no clear difference yet |
| Rug (`RUG`) | safety | 7254 | 0 | 571 | PASS -3.8% (78), CAUTION -13.3% (217), BLOCK -9.3% (65) | no clear difference yet |
| Scan (`SCAN`) | find | 7254 | 0 | 0 | CANDIDATE -15.2% (188), WATCH -5.8% (205), IGNORE -5.2% (45) | works backwards |
| Size (`SIZE`) | buy | 7254 | 0 | 0 | SIZE_OK -8.6% (190), REDUCE -11.5% (231) | no clear difference yet |
| Trend (`TREND`) | flow | 7254 | 0 | 0 | TRENDING +13.1% (1), EMERGING -7.7% (8), QUIET -11.7% (295) | too early |
| Buzz (`BUZZ`) | flow | 174 | 0 | 16 | SOME -15.0% (2), QUIET -14.1% (1) | too early |
| Meta (`META`) | flow | 7244 | 0 | 0 | RISING -16.3% (3), PEAKING -5.5% (19), NO_TREND -11.1% (230), FADING -20.8% (9) | too early |

**Exit's early sales:** -6.2% a coin, against -9.7% if held to the plan (42 coins). Not certain yet.

## Memory

- 6566 coins from 1630 creators, 289 of them seen more than once
- 697 coins crashed 70% or more inside two minutes, 413 migrated

## Exits it can choose

- **Scalp:** stop 12%, trail 12%, target +25%, at most 0.75 min
- **Swing:** stop 20%, trail 25%, target +100%, at most 4 min
- **Runner:** stop 30%, trail 40%, target +400%, at most 20 min
