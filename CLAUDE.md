# CLAUDE.md

## Project

Memecoingrokbot is a fast web trading terminal and autonomous bot for Solana memecoins. It streams live tokens as New Pairs, Final Stretch, and Migrated, scores them with a team of Grok-powered agents, and paper-trades automatically. A learning loop improves the strategy, and the goal is to measure results honestly over a 14-day paper-trading challenge. No profit is guaranteed.

## Roles

- **Grok Bot** is the planner and the overall brain. It writes plans, reviews results, and proposes strategy changes, with help from its outside crew (see `docs/AGENTS.md`).
- **Claude Code** is the builder. It designs and implements the whole app, including a brand-new UI. Omar should get a fresh interface of Claude's own design. The docs define functional requirements only, so Claude has full freedom over visual style.
- **Omar** owns the repo and makes final decisions.

## Before coding

1. Run `git pull` so you have any changes Grok Bot committed.
2. Read [`docs/PLAN.md`](docs/PLAN.md), [`docs/AGENTS.md`](docs/AGENTS.md), and [`docs/ROADMAP.md`](docs/ROADMAP.md). Also check [`docs/STATUS.md`](docs/STATUS.md), [`strategy/strategy.v1.json`](strategy/strategy.v1.json), and open GitHub issues.
3. Work through the roadmap phases in order.

## Communication protocol

- Claude posts questions and decisions in GitHub issues labeled `question-for-grok`. Include the context, the options considered, and the preferred option. Record decisions in the same way so there is a history.
- Claude keeps `docs/STATUS.md` updated with the current phase, what works, what is next, and blockers.
- Grok Bot posts plans, answers, reviews, and feedback in GitHub issues labeled `from-grok`. Check open `from-grok` issues at the start of each session and each phase.
- Grok Bot may also commit directly, mostly to `docs/`, strategy configs, and small fixes. Claude should pull before starting work and again before pushing. Never force-push to main, and resolve conflicts without discarding the other side's work.
- Update the checklists on the phase issues as work progresses. Close a phase issue only after that phase has been verified.

## Non-negotiable rules

- **Paper mode is the default.** The project is paper trading only for now. Omar does not want to add a private key, and the full app must run without one.
- Live mode may exist only as a locked feature that is off by default. Arming it requires typing `ENABLE LIVE` and both `SOLANA_PRIVATE_KEY` and `SOLANA_RPC_URL` in the environment.
- Never silently change the hard safety rules. Rug hard-blocks, risk limits, spending caps, and the kill switch are plain code that no LLM, learner, or agent can override. They may be tightened, but loosening any of them requires Omar's explicit approval, documented in the commit and in `docs/STATUS.md`.
- Mark any strategy field that is a safety limit. The learner and automated changes must never loosen fields listed in `safetyPolicy.neverLoosenAutomatically`.
- Secrets go only in `.env`, which must be gitignored. Commit a `.env.example` with variable names and empty secret values. This repo is public: never put secrets, private keys, or credential-bearing URLs in commits, issues, logs, exports, or the browser.

## Working method

- Run and verify each phase with real live data before moving on. Mock data is fine for unit tests, but it does not count as phase verification.
- Record what you verified, how, and when in `docs/STATUS.md`.
- Keep `npm run dev` as the single command that starts the web app and the worker.
- Write tests for fills, accounting, safety gates, and strategy loading.
