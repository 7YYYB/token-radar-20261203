# Token Launch Radar (`token-radar-01`)

[![make.fun - token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Two-model empirical valuation and launch-odds radar (`radar-dual-v3`) built for **`token-radar-01`** using `Node.js 22+` standard library only with zero network dependencies.

## Architecture & Empirical Design

- **Strictly Disjoint 4-Lane Partition (`758` total protocols in `snapshot.json`)**:
  - **Lane 1 — Watchlist (`40 / 40`)**: 100% coverage of all `$50M+` watchlist protocols.
  - **Lane 2 — Early Clean (`151` protocols)**: `18` clean `>= $50M` sub-protocols + `133` clean `< $50M` early discovery protocols (`191` ranked rows total, zero overlap).
  - **Lane 3 — Live Token Peers (`416` protocols)**: Separated tokened protocols (DefiLlama `mcap_usd`, `gecko_id`, or `symbol` recorded) used for out-of-fold calibration and nearest peer comparables.
  - **Lane 4 — Excluded Set Aside (`151` protocols)**: Audited exclusions for bridges/LSTs/LRTs (`87`), CEXs (`42`), versioned pools (`11`), wrapped/staked/exchange products (`5`), and tokened siblings (`6`).
  - All ranked protocols record no token in DefiLlama (never claiming proof that none exists).

- **Two Held-Out Validated Models (`lib/model.ts`) — No Hardcoded Overrides**:
  - **Model A — Conditional Launch Value (`E[FDV | token]`)**: Huber-Ridge log-linear fit on `128` priced peers (`ln(TVL / $50M)` kept: **5-Fold Blind CV `3.564x`** and **Chronological Walk-Forward `3.096x`**, vs Starter `5.112x` CV / `5.311x` WF). Extra terms (`Category EB`, `7d Flow`, `Age`, `Multi-Chain`) and the `Placebo Noise (slug hash)` control failed double held-out gating and were dropped automatically.
  - **Model B — Token Launch Odds (`P(token launches)`)**: Logistic Ridge fit across `431` clean protocols (`240` clean TGE / `191` pre-token) keeping `Age`, `Category EB Log-Odds (k = 6)`, `TVL`, and `7d Flow` (**5F Brier `0.2042`, AUC `0.729`** vs `0.2480` base; **WF Brier `0.1897`, AUC `0.741`** vs `0.2924` base), dropping `Multi-Chain` (`WF Brier 0.1908`) and beating `Placebo Noise` (`5F Brier 0.2051`).
  - **Expected Implied Value (`implied_value_usd`)**: Strictly non-increasing `Cond_FDV × Launch_Odds` across ranks `1..191`.

- **Net-of-Cost Farming Verdicts & 9-Step Playbooks (`dashboard/`)**:
  - Computes net farming EV after authentic execution-chain gas (`Ink`/`Base`/`Arbitrum`/`Solana`/Ethereum mainnet) and `4.5%` APR capital opportunity cost (**`26 STRONG FARM` >= `$40/hr`**, **`83 SELECTIVE` > `$0`**, **`82 SKIP` <= `$0`**) with deterministic 9-step chronological execution tables (`Day 0` through `TGE`).
  - Runtime self-check in `dashboard/app.js` independently verifies 4-lane disjoint sum (`758/758`), `recomputeRow()` parity (`0/191` mismatch), and monotone ranking (`58,992 B` total `dashboard/` source — 100% uncut in `dossier.json`).

## Running Locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```
