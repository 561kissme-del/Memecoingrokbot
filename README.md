# Grokbot

A Solana meme coin bot that learns from its own trades. Real live prices, pretend money.

![Grokbot's desk](docs/desk.jpg)

```bash
npm start     # then open http://localhost:8790
npm test
npm run sync  # share new knowledge and ideas through GitHub
```

Needs Node 22.13 or newer. There is nothing to install and no key to enter.

Six mini Grokbots share the work: **Scout** finds coins, **Guard** checks safety, **Tape** reads the trading, **Brain** learns, **Trader** buys and **Closer** sells.

The $100 balance stays untouched until a strategy passes an exam on coins it has never seen. Until then the bot makes practice trades. **It is not proven profitable**, and the screen says so until it is.

- [docs/PLAN.md](docs/PLAN.md) and [docs/STATUS.md](docs/STATUS.md): where this is going, and how far it is
- [AGENTS.md](AGENTS.md): how the running bot works
- [knowledge/REPORT.md](knowledge/REPORT.md): what the bot has learned so far
- [knowledge/NOTES.md](knowledge/NOTES.md): what we changed and measured

Data: public Solana servers, PumpPortal and Jupiter. Not financial advice.
