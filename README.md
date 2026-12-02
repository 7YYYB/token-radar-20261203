# Token Launch Radar (`token-radar-01`)

[![make.fun - token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Single-source-of-truth two-model empirical valuation and launch-odds radar (`radar-dual-v4`) built for **`token-radar-01`** using `Node.js 22+` standard library only with zero network dependencies.

## Architecture & Empirical Design

- **Strictly Disjoint 4-Lane Partition (`758` total protocols in `snapshot.json`)**:
  - **Lane 1 — Watchlist (`40 / 40`)**: 100% coverage of all `$50M+` watchlist protocols.
  - **Lane 2 — Early Clean (`151` protocols)**: `18` clean `>= $50M` sub-protocols + `133` clean `< $50M` early discovery protocols (`191` ranked rows total, zero overlap).
  - **Lane 3 — Live Token Peers (`416` protocols)**: Separated tokened protocols (DefiLlama `mcap_usd`, `gecko_id`, or `symbol` recorded) used for out-of-fold calibration and nearest peer comparables.
  - **Lane 4 — Excluded Set Aside (`151` protocols)**: Audited exclusions for bridges/LSTs/LRTs (`87`), CEXs (`42`), versioned pools (`11`), wrapped/staked/exchange products (`5`), and tokened siblings (`6`).
  - All ranked protocols record no token in DefiLlama (never claiming proof that none exists).

- **Two Held-Out Validated Models (`dashboard/engine.js` — 100% Visible in `dossier.json`)**:
  - **Model A — Conditional Launch Value (`E[FDV | token]`)**: Excludes non-DeFi categories (`CEX`, `Bridge`, `Canonical Bridge`, `Cross Chain Bridge`, `Liquid Staking`, `Liquid Restaking`, `Restaked BTC`) and aggregates shared-symbol family TVL (`aggregatePeerTvlBySymbol`, fixing multi-version TVL splitting such as `Aave V2`) across **`90` clean DeFi peers**. Keeps `ln(TVL / $50M)` empirically (**Blind LOO Miss `3.336x`, `32.2%` within-2x, 5-Fold GMean `4.705x`, Walk-Forward `4.721x`**, beating Starter `4.381x` LOO / `4.946x` WF); extra terms (`Category EB`, `7d Flow`, `Age`, `Multi-Chain`) and the `Placebo Noise (slug hash)` control fail double held-out gating and are dropped automatically with zero hardcoded overrides.
  - **Model B — Token Launch Odds (`P(token launches)`)**: Logistic Ridge fit across `433` clean protocols (`242` TGE / `191` pre-token) keeping `Age`, `Category EB Log-Odds (k = 6)`, `TVL`, and `7d Flow` (**5F Brier `0.2027`, AUC `0.735`** vs `0.2481` base; **WF Brier `0.1890`, AUC `0.741`** vs `0.2932` base), dropping `Multi-Chain` (`WF Brier 0.1901`) and beating `Placebo Noise` (`5F Brier 0.2030`).
  - **Expected Implied Value (`implied_value_usd`)**: Strictly non-increasing `Cond_FDV × Launch_Odds` across ranks `1..191`.

- **Yield-Adjusted Farm EV Verdicts & 9-Step Playbooks (`dashboard/`)**:
  - Computes net farming EV after authentic execution-chain gas (`Ink`/`Base`/`Arbitrum`/`Solana`/Ethereum mainnet) and yield-adjusted capital opportunity cost (**`0.75%` APR net spread** on yield-bearing categories vs **`2.5%` APR drag** on active LP/margin) across `40 STRONG FARM` (>= `$40/hr`), `102 SELECTIVE` (> `$0`), and `49 SKIP` (<= `$0`) with deterministic 9-step chronological execution plans (`Day 0` through `TGE`) and paginated UI views (`10` rows/page on board, `9` rows/page on filtered cohorts).
  - Runtime self-check in `dashboard/app.js` independently verifies 4-lane disjoint sum (`758/758`), `recomputeRow()` parity (`0/191` mismatch), and monotone ranking (`61,107 B` total `dashboard/` source; `61,446 B` `dossier.text` — 100% uncut below `65,536 B`).

## Running Locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```
