// Every number that shapes how Grokbot trades lives here.
export const PORT = Number(process.env.PORT) || 8790;
export const HTTP_RPC = process.env.SOLANA_HTTP || 'https://api.mainnet-beta.solana.com';
export const WS_RPC = process.env.SOLANA_WS || 'wss://solana.publicnode.com';
export const JUP = 'https://datapi.jup.ag';
export const PUMPPORTAL = 'wss://pumpportal.fun/api/data';

export const FEED = {
  pollGapMs: 450,        // one batch of 100 accounts; the free server allows 40 calls per 10 s, shared with other bots on this PC
  minCycleMs: 850,       // no need to re-read a short list more often than this
  maxAccounts: 260,      // everything watched is re-read about once a second
  streamCoins: 19,       // free limit of the fast lane
  keepMs: 21 * 60_000,   // price history kept per coin
  quietMs: 90_000,       // no launches for this long means the launch line is dead
  gapVoidMs: 45_000      // a pretend trade with a longer hole in its prices is thrown away
};

// Costs of one buy or one sell. pump.fun takes the fee both times; after migration it depends on market cap (pump.fun/docs/fees, updated 2026-12-07).
export const COST = {
  curve: 0.0125, slip: 0.0035, flatUsd: 0.03, delayMs: 1000, // fee before migration, room for slippage, network and priority fee, time for an order to land
  tiers: [[420, 1.25], [1470, 1.2], [2460, 1.15], [3440, 1.1], [4420, 1.05], [9820, 1], [14740, 0.95], [19650, 0.9], [24560, 0.85], [29470, 0.8]], topPct: 0.75 // below this many SOL of market cap, in %. Bigger coins pay even less, which is left out on purpose
};

// Three ways to leave a trade. The learner decides which one suits a coin.
export const PLANS = {
  scalp: { name: 'Scalp', stop: 0.12, trail: 0.12, take: 0.25, maxMs: 45_000 },
  swing: { name: 'Swing', stop: 0.20, trail: 0.25, take: 1.0, maxMs: 4 * 60_000 },
  runner: { name: 'Runner', stop: 0.30, trail: 0.40, take: 4.0, maxMs: 20 * 60_000 }
};
export const PLAN_IDS = Object.keys(PLANS);

export const MAX_AGE_MS = 5 * 86_400_000; // the owner's rule: coins this old hardly move, so fees eat the trade
export const MOMENT = { minAgeMs: 20_000, minMcap: 4000, minActive30: 4, gapMs: 60_000, maxPerCoin: 8 };

export const BOOK = { startSol: 10, practiceStart: 10, practiceSol: 0.15, practiceOpen: 4, practiceGapMs: 20_000 }; // limits for the balance come from strategy/

// Losing makes it pickier: one point of expected profit per 20 health lost, up to 2%. Past coins gave no evidence for asking more, and then it would never buy at all.
export const HEALTH = { perPercent: 20, maxNeed: 2, restCoins: 10 };

export const MINIS = { plan: 'swing', minCoins: 60, minSide: 20, tests: [0.5, 0.67, 0.84], z: 1.28 }; // each mini brain is checked three times on coins newer than it learned from
export const LEARN = { firstCoins: 120, everyCoins: 60, refreshCoins: 10, minPickCoins: 20, second: { coins: 40, z: 1.96, giveUpAfter: 600 }, proofTrades: 100, demoteAfter: 20, demoteBelow: -3 };

export const GUARD = { devPct: 10, bundlePct: 30, serialMints: 100, serialRate: 0.03 };
