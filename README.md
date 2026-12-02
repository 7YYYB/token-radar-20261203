# Token Launch Radar (`token-radar-01`)

[![make.fun - token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/7YYYB/token-radar-20261203/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Empirical cross-sectional valuation engine (`radar-ridge-v2`) and offline airdrop research desk built for **`token-radar-01`** (`Node.js 22+` standard library only, zero external network dependencies).

## Key Capabilities

- **Clean Pre-Token Universe (`191` ranked rows out of `758` protocols)**:
  - **40 / 40 Watchlist Protocols** (`>= $50M` TVL floor, 100% coverage).
  - **18 Clean `>= $50M` Sub-Protocols** not on the watchlist (e.g., `Sentora Curator`, `Polymarket International`, `BitFi Basis`).
  - **133 Clean Early Discovery Protocols (`< $50M` TVL)** below the watchlist floor.
  - **567 Audited Exclusions**: `416` protocols recording a token, `87` bridges / canonical bridges / LSTs / LRTs / restaked BTC, `42` CEXs, `11` versioned deployments, `5` wrapped/staked/exchange-named pools, and `6` sibling-tokened sub-protocols (`solv-strategies`, `gmx-solana`, `kava-mint`, `manta-cedefi`, `metalx-swap`, `flying-tulip-ftusd`).
  - Note: DefiLlama's record indicates no recorded token; it is not proof that none exists.

- **Empirical Multivariate Huber-Ridge Valuation (`lib/model.ts`)**:
  - Fits `ln(mcap_usd) = b0 + b_tvl*ln(TVL/$50M) + b_growth*tanh(7d/50) + b_age*ln(1+ageY) + b_chains*ln(chains) + Cat_EB` directly across all `128` token-bearing peers in `snapshot.json` with Empirical-Bayes category residual shrinkage (`k = 3`) and economic sign bounds.
  - Computes live **In-Sample (`R² = 0.3223`, `MedAPE = 76.3%`)** and **Leave-One-Out Cross-Validation (`R² = 0.1522`, `MedAPE = 84.0%`)** diagnostics vs starter baseline (`R² = 0.0178`, `MedAPE = 88.6%`).
  - Attaches **named tokened peer comparables** (`TVL`, `MCap`, `MCap/TVL`), **Bear/Base/Bull IQR bands**, **Est. Community Airdrop Pool**, **Yield per `$10,000` TVL**, and **Early Discovery Score (0–100)** to every row.

- **Authentic Category Playbooks & Offline Dashboard (`dashboard/`)**:
  - Generates **5 concrete, domain-authentic DeFi steps** per protocol using authentic active execution chains, explicit gas/capital/time budgets, and quantitative risk guardrails — verified 100% identical between `board.json` and `dashboard/app.js`.
  - Renders `1440x900` views via `?view=board`, `?view=detail&slug=...`, `?view=filtered&scope=early&sort=growth`, and `?view=model`, keeping `dashboard/` under `58 KB` (`100%` uncut in `dossier.json`).

## Running Locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```
