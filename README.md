# Token Launch Radar (`token-radar-01`)

[![make.fun - token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Empirical peer valuation engine and offline airdrop research dashboard built for the **`token-radar-01`** competition (`Node.js 22+` standard library only, zero external network dependencies).

## Overview

- **Clean Pre-Token Universe (`191` ranked rows out of `758` protocols)**:
  - **40 / 40 Watchlist Protocols** (`>= $50M` TVL floor, 100% coverage).
  - **18 Clean `>= $50M` Sub-Protocols** not on the watchlist (e.g., `Polymarket International`, `Sentora Curator`, `BitFi Basis`, `Extended Perps`, `Loopscale Lending`).
  - **133 Clean Early Discovery Protocols (`< $50M` TVL)** surfaced below the watchlist floor.
  - **567 Audited Exclusions**: `416` protocols recording a token (`mcap_usd`, `gecko_id`, or `symbol`), `87` bridges / canonical bridges / LSTs / restaked assets, `42` CEXs, `11` versioned deployments, `5` wrapped/staked/exchange-named pools, and `6` sibling-tokened sub-protocols (`solv-strategies`, `gmx-solana`, `kava-mint`, `manta-cedefi`, `metalx-swap`, `flying-tulip-ftusd`).
  - Note: DefiLlama's index records no token for included rows; it is not proof that no token exists.

- **Empirical Peer Value Model (`radar-eb2` in `lib/model.ts`)**:
  - Computes empirical category `mcap_usd / tvl_usd` medians and IQRs directly from the `128` token-bearing peers in `snapshot.json`, applying **empirical-Bayes shrinkage** (`k = 5`) toward the global DeFi geometric median (`0.2341x`) so small `n = 1..2` categories remain well-calibrated.
  - Fits **sub-linear log-TVL scale elasticity** (`beta = 0.7032`) via 90%-trimmed OLS over tokened peers.
  - Combines **smoothly bounded `tanh` 7-day TVL momentum**, **pre-token seasoning** (`listed_at` vs `as_of`), and **multi-chain footprint breadth** (`chains.length`) to output **Bear / Base / Bull Implied FDV**, **Estimated Community Airdrop Pool**, **Yield per `$10,000` TVL**, **Early Discovery Score (0–100)**, and **Conviction Tier**.

- **Costed & Timed Farm Plans + Interactive Dashboard (`dashboard/`)**:
  - Generates **6 concrete, chain-aware steps** per protocol factoring gas tiers (ultra-low-fee Solana/Sui/Hyperliquid vs L2s vs Ethereum L1), TVL-adjusted capital bands, category-specific mechanics, epoch hold windows, risk audits, and approval hygiene.
  - Interactive **Protocol Detail Drawer** (`?view=detail&slug=...`) with exact client-side `recomputeImpliedValue()` parity check, **Personal Capital ROI Estimator**, and interactive checklist.
  - Built-in **Early Gems view** (`?view=filtered&scope=early&sort=growth`), **Live Peers view** (`?view=live`), and **Empirical Model & Exclusion Audit view** (`?view=model`), plus inline SVG log-scatter and category peer charts rendered strictly from `window.RADAR_DATA`.

## Running Locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Determinism, gate validation (`validateBoard`), zero external URLs in `dashboard/`, and `buildDossier` canonical byte equivalence are verified across consecutive runs.
