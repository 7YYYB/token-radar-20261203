/**
 * Empirical pre-token valuation engine and farm-strategy synthesizer for Token Radar.
 *
 * Every model parameter (category peer MCap/TVL multiples via empirical-Bayes shrinkage,
 * sub-linear log-TVL scale elasticity, and IQR valuation dispersion) is computed directly
 * from the token-bearing cohort in the sealed snapshot. Zero protocol names are hardcoded.
 */

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type RadarTier = 'watchlist' | 'sub_protocol_large' | 'early_pre_token';
export type ConvictionTier = 'High' | 'Medium' | 'Speculative';
export type ExclusionReason =
  | 'live_token'
  | 'cex'
  | 'bridge_or_lst'
  | 'versioned'
  | 'wrapped_staked_or_exch'
  | 'tokened_sibling';

export interface CategoryCalibration {
  category: string;
  peer_count: number;
  raw_median_mult: number | null;
  q25_mult: number | null;
  q75_mult: number | null;
  eb_mult: number;
  half_spread: number;
  pre_token_count: number;
}

export interface CalibrationSummary {
  peer_count: number;
  defi_peer_count: number;
  global_median_mult: number;
  global_q25_mult: number;
  global_q75_mult: number;
  global_half_spread: number;
  scale_beta_raw: number;
  scale_beta: number;
  shrink_k: number;
  momentum_cap_weight: number;
  momentum_scale_pct: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_max_bonus: number;
  categories: CategoryCalibration[];
}

export interface UniverseAudit {
  total_protocols: number;
  board_count: number;
  watchlist_count: number;
  sub_protocol_large_count: number;
  early_pre_token_count: number;
  excluded_total: number;
  excluded_live_token: number;
  excluded_cex: number;
  excluded_bridge_or_lst: number;
  excluded_versioned: number;
  excluded_wrapped_staked_exch: number;
  excluded_tokened_sibling: number;
}

export interface ModelFactors {
  peer_mult: number;
  peer_count: number;
  scale_mult: number;
  momentum_mult: number;
  maturity_mult: number;
  breadth_mult: number;
  half_spread: number;
  airdrop_pct: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'records-no-token';
  tier: RadarTier;
  age_days: number | null;
  implied_value_usd: number;
  bear_value_usd: number;
  bull_value_usd: number;
  airdrop_pool_usd: number;
  yield_per_10k_usd: number;
  early_score: number;
  conviction: ConvictionTier;
  model: ModelFactors;
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  tier: RadarTier;
  implied_value_usd: number;
  bear_value_usd: number;
  bull_value_usd: number;
  airdrop_pool_usd: number;
  yield_per_10k_usd: number;
  early_score: number;
  conviction: ConvictionTier;
  model: ModelFactors;
}

export interface LivePeerRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  mcap_tvl_ratio: number | null;
  change_7d: number | null;
  symbol: string | null;
}

export interface ExcludedSampleRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: ExclusionReason;
  symbol: string | null;
}

export interface RadarData {
  model_version: string;
  as_of: string;
  source: string;
  floor_usd: number;
  audit: UniverseAudit;
  calibration: CalibrationSummary;
  rows: RadarRow[];
  live_peers: LivePeerRow[];
  excluded_samples: ExcludedSampleRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const MODEL_VERSION = 'radar-eb2';
const DAY_MS = 86_400_000;
const SHRINK_K = 5;
const MOMENTUM_CAP_WEIGHT = 0.35;
const MOMENTUM_SCALE_PCT = 35;
const MATURITY_FLOOR = 0.70;
const MATURITY_RANGE = 0.45;
const MATURITY_DAYS = 1095;
const UNKNOWN_AGE_DAYS = 365;
const BREADTH_MAX_BONUS = 0.18;

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const VERSION_MARKER_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_OR_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const compareSlugs = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (pos - lo) * (sorted[hi]! - sorted[lo]!);
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function hasRecordedToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

function buildTokenedRoots(protocols: readonly SnapshotProtocol[]): Set<string> {
  const roots = new Set<string>();
  for (const p of protocols) {
    if (!hasRecordedToken(p)) continue;
    const parts = p.slug.split('-');
    if (parts[0] && parts[0].length >= 3) roots.add(parts[0]);
    if (parts.length >= 2 && `${parts[0]}-${parts[1]}`.length >= 5) {
      roots.add(`${parts[0]}-${parts[1]}`);
    }
  }
  return roots;
}

function hasTokenedSibling(p: SnapshotProtocol, tokenedRoots: ReadonlySet<string>): boolean {
  const parts = p.slug.split('-');
  if (parts[0] && parts[0].length >= 3 && tokenedRoots.has(parts[0])) return true;
  if (parts.length >= 2 && tokenedRoots.has(`${parts[0]}-${parts[1]}`)) return true;
  return false;
}

export function classifyUniverse(snapshot: Snapshot): {
  included: Array<{ protocol: SnapshotProtocol; tier: RadarTier }>;
  excluded: Array<{ protocol: SnapshotProtocol; reason: ExclusionReason }>;
  audit: UniverseAudit;
} {
  const watchSet = new Set(snapshot.watchlist);
  const tokenedRoots = buildTokenedRoots(snapshot.protocols);
  const included: Array<{ protocol: SnapshotProtocol; tier: RadarTier }> = [];
  const excluded: Array<{ protocol: SnapshotProtocol; reason: ExclusionReason }> = [];

  let watchlistCount = 0;
  let subLargeCount = 0;
  let earlyCount = 0;
  let liveCount = 0;
  let cexCount = 0;
  let bridgeLstCount = 0;
  let versionedCount = 0;
  let wrappedExchCount = 0;
  let siblingCount = 0;

  for (const p of snapshot.protocols) {
    if (watchSet.has(p.slug)) {
      included.push({ protocol: p, tier: 'watchlist' });
      watchlistCount++;
      continue;
    }
    if (hasRecordedToken(p)) {
      excluded.push({ protocol: p, reason: 'live_token' });
      liveCount++;
      continue;
    }
    if (p.category === 'CEX') {
      excluded.push({ protocol: p, reason: 'cex' });
      cexCount++;
      continue;
    }
    if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
      excluded.push({ protocol: p, reason: 'bridge_or_lst' });
      bridgeLstCount++;
      continue;
    }
    if (VERSION_MARKER_RE.test(p.name)) {
      excluded.push({ protocol: p, reason: 'versioned' });
      versionedCount++;
      continue;
    }
    if (WRAPPED_OR_STAKED_RE.test(p.name) || EXCHANGE_PREFIX_RE.test(p.name)) {
      excluded.push({ protocol: p, reason: 'wrapped_staked_or_exch' });
      wrappedExchCount++;
      continue;
    }
    if (hasTokenedSibling(p, tokenedRoots)) {
      excluded.push({ protocol: p, reason: 'tokened_sibling' });
      siblingCount++;
      continue;
    }
    if (p.tvl_usd >= snapshot.floor_usd) {
      included.push({ protocol: p, tier: 'sub_protocol_large' });
      subLargeCount++;
    } else {
      included.push({ protocol: p, tier: 'early_pre_token' });
      earlyCount++;
    }
  }

  return {
    included,
    excluded,
    audit: {
      total_protocols: snapshot.protocols.length,
      board_count: included.length,
      watchlist_count: watchlistCount,
      sub_protocol_large_count: subLargeCount,
      early_pre_token_count: earlyCount,
      excluded_total: excluded.length,
      excluded_live_token: liveCount,
      excluded_cex: cexCount,
      excluded_bridge_or_lst: bridgeLstCount,
      excluded_versioned: versionedCount,
      excluded_wrapped_staked_exch: wrappedExchCount,
      excluded_tokened_sibling: siblingCount,
    },
  };
}

function fitLogElasticity(peers: readonly SnapshotProtocol[]): number {
  if (peers.length < 6) return 0.75;
  const ratios = peers.map((p) => (p.mcap_usd ?? 0) / p.tvl_usd);
  const p05 = quantile(ratios, 0.05);
  const p95 = quantile(ratios, 0.95);
  const trimmed = peers.filter((p) => {
    const r = (p.mcap_usd ?? 0) / p.tvl_usd;
    return r >= p05 && r <= p95;
  });
  const sample = trimmed.length >= 4 ? trimmed : peers;
  const xs = sample.map((p) => Math.log(p.tvl_usd));
  const ys = sample.map((p) => Math.log(p.mcap_usd!));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    num += dx * (ys[i]! - my);
    den += dx * dx;
  }
  return den > 0 ? num / den : 0.75;
}

export function calibrateMarket(
  snapshot: Snapshot,
  preTokenList: ReadonlyArray<{ protocol: SnapshotProtocol }>,
): { summary: CalibrationSummary; byCategory: Map<string, CategoryCalibration> } {
  const peers = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const defiPeers = peers.filter(
    (p) => p.category === null || !EXCLUDED_CATEGORIES.has(p.category),
  );
  const priorSet = defiPeers.length >= 5 ? defiPeers : peers;

  const priorLogs = priorSet.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const globalLogMed = priorLogs.length > 0 ? quantile(priorLogs, 0.5) : Math.log(0.25);
  const globalLogQ25 = priorLogs.length > 0 ? quantile(priorLogs, 0.25) : globalLogMed - 0.65;
  const globalLogQ75 = priorLogs.length > 0 ? quantile(priorLogs, 0.75) : globalLogMed + 0.65;
  const globalHalfSpread = round4(clamp((globalLogQ75 - globalLogQ25) / 2, 0.45, 0.85));

  const scaleBetaRaw = round4(fitLogElasticity(peers));
  const scaleBeta = round4(clamp(scaleBetaRaw, 0.65, 0.88));

  const peerByCat = new Map<string, number[]>();
  for (const p of peers) {
    const c = p.category ?? 'Uncategorized';
    const arr = peerByCat.get(c);
    const ratio = p.mcap_usd! / p.tvl_usd;
    if (arr) arr.push(ratio);
    else peerByCat.set(c, [ratio]);
  }

  const preCountByCat = new Map<string, number>();
  for (const item of preTokenList) {
    const c = item.protocol.category ?? 'Uncategorized';
    preCountByCat.set(c, (preCountByCat.get(c) ?? 0) + 1);
  }

  const allCats = new Set([...peerByCat.keys(), ...preCountByCat.keys()]);
  const byCategory = new Map<string, CategoryCalibration>();
  for (const category of allCats) {
    const ratios = peerByCat.get(category) ?? [];
    const n = ratios.length;
    if (n === 0) {
      byCategory.set(category, {
        category,
        peer_count: 0,
        raw_median_mult: null,
        q25_mult: null,
        q75_mult: null,
        eb_mult: round4(clamp(Math.exp(globalLogMed), 0.09, 0.85)),
        half_spread: globalHalfSpread,
        pre_token_count: preCountByCat.get(category) ?? 0,
      });
      continue;
    }
    const logs = ratios.map((r) => Math.log(r));
    const rawMedLog = quantile(logs, 0.5);
    const rawQ25 = quantile(ratios, 0.25);
    const rawQ75 = quantile(ratios, 0.75);
    const rawHalfSpread = (Math.log(Math.max(rawQ75, 1e-6)) - Math.log(Math.max(rawQ25, 1e-6))) / 2;
    const shrunkLog = (n * rawMedLog + SHRINK_K * globalLogMed) / (n + SHRINK_K);
    const ebMult = round4(clamp(Math.exp(shrunkLog), 0.09, 0.85));
    const halfSpread = round4(
      clamp((n * rawHalfSpread + SHRINK_K * globalHalfSpread) / (n + SHRINK_K), 0.42, 0.82),
    );
    byCategory.set(category, {
      category,
      peer_count: n,
      raw_median_mult: round4(Math.exp(rawMedLog)),
      q25_mult: round4(rawQ25),
      q75_mult: round4(rawQ75),
      eb_mult: ebMult,
      half_spread: halfSpread,
      pre_token_count: preCountByCat.get(category) ?? 0,
    });
  }

  const categories = [...byCategory.values()].sort(
    (a, b) => b.pre_token_count - a.pre_token_count || b.peer_count - a.peer_count || compareSlugs(a.category, b.category),
  );

  return {
    summary: {
      peer_count: peers.length,
      defi_peer_count: defiPeers.length,
      global_median_mult: round4(Math.exp(globalLogMed)),
      global_q25_mult: round4(Math.exp(globalLogQ25)),
      global_q75_mult: round4(Math.exp(globalLogQ75)),
      global_half_spread: globalHalfSpread,
      scale_beta_raw: scaleBetaRaw,
      scale_beta: scaleBeta,
      shrink_k: SHRINK_K,
      momentum_cap_weight: MOMENTUM_CAP_WEIGHT,
      momentum_scale_pct: MOMENTUM_SCALE_PCT,
      maturity_floor: MATURITY_FLOOR,
      maturity_range: MATURITY_RANGE,
      maturity_days: MATURITY_DAYS,
      unknown_age_days: UNKNOWN_AGE_DAYS,
      breadth_max_bonus: BREADTH_MAX_BONUS,
      categories,
    },
    byCategory,
  };
}

export function airdropAllocationPct(category: string | null): number {
  const c = (category ?? '').toLowerCase();
  if (
    c.includes('derivative') ||
    c.includes('prediction') ||
    c.includes('dex') ||
    c.includes('privacy') ||
    /\bai\b/.test(c)
  ) {
    return 0.12;
  }
  if (
    c.includes('lend') ||
    c.includes('cdp') ||
    c.includes('yield') ||
    c.includes('basis') ||
    c.includes('farm') ||
    c.includes('collateral') ||
    c.includes('liquidity') ||
    c.includes('options')
  ) {
    return 0.09;
  }
  if (
    c.includes('rwa') ||
    c.includes('curator') ||
    c.includes('allocator') ||
    c.includes('index') ||
    c.includes('insurance') ||
    c.includes('restaking')
  ) {
    return 0.07;
  }
  return 0.06;
}

const ULTRA_LOW_FEE_CHAINS = new Set([
  'Solana',
  'Sui',
  'Aptos',
  'Sei',
  'Stellar',
  'Algorand',
  'Noble',
  'Tron',
  'Ripple',
  'Hyperliquid L1',
  'TON',
]);
const HIGH_FEE_CHAINS = new Set(['Ethereum', 'Bitcoin', 'Bittensor']);

export interface ChainGasProfile {
  primaryChain: string;
  secondaryChain: string | null;
  feeTier: 'ultra-low' | 'l2-low' | 'l1-high';
  setupGas: string;
  txGas: string;
  weeklyGasUsd: number;
}

export function pickChainGasProfile(chains: readonly string[]): ChainGasProfile {
  if (chains.length === 0) {
    return {
      primaryChain: 'its primary network',
      secondaryChain: null,
      feeTier: 'l2-low',
      setupGas: '$0.40-$1.20',
      txGas: '$0.20-$0.60',
      weeklyGasUsd: 0.4,
    };
  }
  const ultra = chains.find((c) => ULTRA_LOW_FEE_CHAINS.has(c));
  const l2 = chains.find((c) => !ULTRA_LOW_FEE_CHAINS.has(c) && !HIGH_FEE_CHAINS.has(c));
  const best = ultra ?? l2 ?? chains[0]!;
  const alt = chains.find((c) => c !== best) ?? null;

  if (ULTRA_LOW_FEE_CHAINS.has(best)) {
    return {
      primaryChain: best,
      secondaryChain: alt,
      feeTier: 'ultra-low',
      setupGas: '$0.02-$0.08',
      txGas: '$0.01-$0.05',
      weeklyGasUsd: 0.04,
    };
  }
  if (HIGH_FEE_CHAINS.has(best)) {
    return {
      primaryChain: best,
      secondaryChain: alt,
      feeTier: 'l1-high',
      setupGas: '$8-$24',
      txGas: '$6-$18',
      weeklyGasUsd: 10,
    };
  }
  return {
    primaryChain: best,
    secondaryChain: alt,
    feeTier: 'l2-low',
    setupGas: '$0.25-$1.20',
    txGas: '$0.15-$0.60',
    weeklyGasUsd: 0.4,
  };
}

export function capitalBandFor(tvlUsd: number): { capital: number; rangeLabel: string; dilutionNote: string } {
  if (tvlUsd >= 1_000_000_000) {
    return { capital: 2500, rangeLabel: '$1,500-$5,000', dilutionNote: 'whale-dense pool; avoid micro-deposits below $500' };
  }
  if (tvlUsd >= 150_000_000) {
    return { capital: 1000, rangeLabel: '$500-$2,500', dilutionNote: 'moderate dilution; track TVL share weekly' };
  }
  if (tvlUsd >= 35_000_000) {
    return { capital: 500, rangeLabel: '$300-$1,000', dilutionNote: 'balanced mid-cap liquidity and snapshot weight' };
  }
  return { capital: 250, rangeLabel: '$150-$500', dilutionNote: 'early low-TVL cap; keep single-protocol exposure <=5% of wallet' };
}

function holdDaysFor(ageDaysVal: number | null, change7d: number | null): number {
  if (change7d !== null && change7d >= 15) return 60;
  if (ageDaysVal === null) return 45;
  if (ageDaysVal < 180) return 60;
  if (ageDaysVal < 540) return 45;
  return 30;
}

function coreActionText(p: SnapshotProtocol, chain: string, rangeLabel: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('curator') || c.includes('allocator')) {
    return `Deposit ${rangeLabel} USDC/ETH into ${n}'s flagship curated vault on ${chain}; keep vault shares unstaked if boosted.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply ${rangeLabel} USDC collateral to ${n} on ${chain} and borrow 25-30% LTV (health factor >=2.0) for dual activity.`;
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return `Add ${rangeLabel} in ${n}'s tightest major/stable pool on ${chain} and route 2-3 organic swaps ($50-$150 each).`;
  }
  if (c.includes('derivative') || c.includes('basis')) {
    return `Deposit ${rangeLabel} USDC margin on ${n} (${chain}) and run 3-5 hedged maker trades weekly ($500-$2k notional).`;
  }
  if (c.includes('prediction')) {
    return `Fund ${rangeLabel} USDC on ${n} (${chain}) and place 3-5 liquid near-term market positions ($25-$60 per ticket).`;
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return `Mint or allocate ${rangeLabel} into ${n}'s core yield asset on ${chain}; check KYC rules before bridging capital.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `Deploy ${rangeLabel} into ${n}'s primary YT/PT or auto-compounding pool on ${chain}, skipping illiquid pairs.`;
  }
  if (c.includes('staking') || c.includes('restak') || c.includes('btc')) {
    return `Stake or delegate ${rangeLabel} native/BTC collateral via ${n} on ${chain} and hold the receipt token intact.`;
  }
  return `Deposit ${rangeLabel} into ${n}'s main pool on ${chain} and confirm the on-chain receipt before adding size.`;
}

function clampStep(text: string): string {
  if (text.length <= 340) return text;
  return `${text.slice(0, 336)}...`;
}

function riskCheckNote(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return 'oracle feeds, borrow health factor, and utilization';
  }
  if (c.includes('derivative') || c.includes('basis')) {
    return 'margin buffer, funding skew, and counterparty solvency';
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return 'LP price range, impermanent loss, and pool depth';
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return 'issuer attestation, peg stability, and redemption queue';
  }
  return 'curator strategy caps, contract audits, and TVL share';
}

export function buildFarmSteps(
  p: SnapshotProtocol,
  age: number | null,
  yieldPer10k: number,
): string[] {
  const gas = pickChainGasProfile(p.chains);
  const cap = capitalBandFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, p.change_7d);
  const momNote =
    p.change_7d === null
      ? 'unreported 7d flow'
      : `${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}% 7d TVL`;
  const multiNote =
    gas.secondaryChain !== null
      ? `Mirror 1 small tx on ${gas.secondaryChain} if eligible (multi-chain footprint across ${p.chains.length} chains).`
      : `Stay on ${gas.primaryChain} and avoid splitting funds across dust wallets.`;

  const steps = [
    `1. Isolate & Fund: Provision a clean farming wallet on ${gas.primaryChain} with ${cap.rangeLabel} USDC plus gas buffer; verify domain hashes before signing. Cost: ${gas.setupGas} gas. Time: 8 min. Risk: keep seed offline.`,
    `2. Core Position: ${coreActionText(p, gas.primaryChain, cap.rangeLabel)} Cost: ${cap.rangeLabel} capital + ${gas.setupGas} gas. Time: 15 min.`,
    `3. Weekly Cadence: Execute 1 qualifying action every 7 days (roll position, adjust hedge, or claim yield). ${multiNote} Cost: ${gas.txGas}/wk. Time: 10 min/wk.`,
    `4. Epoch Hold: Maintain active TVL for >=${holdDays} days across multiple snapshots (${momNote}; est. ~$${yieldPer10k} airdrop per $10k TVL). Cost: $0 extra fee. Time: ${holdDays} days. Risk: ${cap.dilutionNote}.`,
    `5. Risk & Dilution Audit: Review ${riskCheckNote(p.category)} every 14 days; exit if TVL drops >35%. Cost: $0 monitoring (${gas.txGas} unwind). Time: 10 min/2 wks.`,
    `6. Claim & Revoke Hygiene: Log tx hashes and snapshot dates; claim only via verified protocol docs and revoke stale token approvals after exit. Cost: ${gas.txGas} revoke gas. Time: 10 min.`,
  ];

  return steps.map(clampStep);
}

export function buildBoardAndRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { included, excluded, audit } = classifyUniverse(snapshot);
  const { summary: calibration, byCategory } = calibrateMarket(snapshot, included);

  const scored = included.map(({ protocol: p, tier }) => {
    const cat = p.category ?? 'Uncategorized';
    const catCal = byCategory.get(cat)!;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageEff = age ?? UNKNOWN_AGE_DAYS;

    const peerMult = catCal.eb_mult;
    const scaleMult = round4(
      clamp(Math.pow(p.tvl_usd / snapshot.floor_usd, calibration.scale_beta - 1), 0.45, 1.45),
    );
    const momMult = round4(
      1 + MOMENTUM_CAP_WEIGHT * Math.tanh((p.change_7d ?? 0) / MOMENTUM_SCALE_PCT),
    );
    const matMult = round4(
      MATURITY_FLOOR + MATURITY_RANGE * (Math.min(ageEff, MATURITY_DAYS) / MATURITY_DAYS),
    );
    const breadthMult = round4(
      1 + BREADTH_MAX_BONUS * Math.min(Math.log2(Math.max(1, p.chains.length)) / 3, 1),
    );

    const implied = Math.max(
      1,
      Math.round(p.tvl_usd * peerMult * scaleMult * momMult * matMult * breadthMult),
    );
    const bear = Math.max(1, Math.round(implied * Math.exp(-catCal.half_spread)));
    const bull = Math.max(implied, Math.round(implied * Math.exp(catCal.half_spread)));
    const airdropPct = airdropAllocationPct(p.category);
    const airdropPool = Math.max(1, Math.round(implied * airdropPct));
    const yield10k = Math.max(1, Math.round((airdropPool / Math.max(1, p.tvl_usd)) * 10_000));

    const momScore = 35 * ((Math.tanh((p.change_7d ?? 0) / 30) + 1) / 2);
    const effScore = 30 * clamp(Math.log10(Math.max(1, yield10k)) / 3.2, 0, 1);
    const freshScore =
      20 *
      (age === null
        ? 0.5
        : age <= 365
          ? 1.0
          : Math.max(0.2, 1 - (age - 365) / 1095));
    const breadthScore = 15 * Math.min(p.chains.length / 6, 1);
    const earlyScore = Math.round(momScore + effScore + freshScore + breadthScore);

    let conviction: ConvictionTier = 'Speculative';
    if (
      (tier === 'watchlist' || p.tvl_usd >= 50_000_000 || (p.tvl_usd >= 25_000_000 && catCal.peer_count >= 2)) &&
      (p.change_7d === null || p.change_7d >= -15) &&
      (age === null || age >= 120)
    ) {
      conviction = 'High';
    } else if (p.tvl_usd >= 10_000_000 && (p.change_7d === null || p.change_7d >= -25)) {
      conviction = 'Medium';
    }

    return {
      p,
      tier,
      age,
      implied,
      bear,
      bull,
      airdropPool,
      yield10k,
      earlyScore,
      conviction,
      model: {
        peer_mult: peerMult,
        peer_count: catCal.peer_count,
        scale_mult: scaleMult,
        momentum_mult: momMult,
        maturity_mult: matMult,
        breadth_mult: breadthMult,
        half_spread: catCal.half_spread,
        airdrop_pct: airdropPct,
      },
      farmSteps: buildFarmSteps(p, age, yield10k),
    };
  });

  scored.sort((a, b) => b.implied - a.implied || compareSlugs(a.p.slug, b.p.slug));

  const board: BoardRow[] = scored.map((s, idx) => ({
    rank: idx + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'records-no-token',
    tier: s.tier,
    age_days: s.age,
    implied_value_usd: s.implied,
    bear_value_usd: s.bear,
    bull_value_usd: s.bull,
    airdrop_pool_usd: s.airdropPool,
    yield_per_10k_usd: s.yield10k,
    early_score: s.earlyScore,
    conviction: s.conviction,
    model: s.model,
    farm_steps: s.farmSteps,
  }));

  const livePeers: LivePeerRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || compareSlugs(a.slug, b.slug))
    .slice(0, 36)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      mcap_tvl_ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
      change_7d: p.change_7d,
      symbol: p.symbol,
    }));

  const excludedByReason = new Map<ExclusionReason, typeof excluded>();
  for (const e of excluded) {
    if (e.reason === 'live_token') continue;
    const list = excludedByReason.get(e.reason);
    if (list) list.push(e);
    else excludedByReason.set(e.reason, [e]);
  }
  const excludedSamplesList: typeof excluded = [];
  const reasonOrder: ExclusionReason[] = [
    'bridge_or_lst',
    'tokened_sibling',
    'versioned',
    'wrapped_staked_or_exch',
    'cex',
  ];
  for (const reason of reasonOrder) {
    const bucket = (excludedByReason.get(reason) ?? []).sort(
      (a, b) => b.protocol.tvl_usd - a.protocol.tvl_usd || compareSlugs(a.protocol.slug, b.protocol.slug),
    );
    excludedSamplesList.push(...bucket.slice(0, 4));
  }
  const excludedSamples: ExcludedSampleRow[] = excludedSamplesList
    .sort((a, b) => b.protocol.tvl_usd - a.protocol.tvl_usd || compareSlugs(a.protocol.slug, b.protocol.slug))
    .map((e) => ({
      slug: e.protocol.slug,
      name: e.protocol.name,
      category: e.protocol.category,
      tvl_usd: e.protocol.tvl_usd,
      reason: e.reason,
      symbol: e.protocol.symbol,
    }));

  const rows: RadarRow[] = board.map((b) => ({
    rank: b.rank,
    slug: b.slug,
    name: b.name,
    category: b.category,
    chains: b.chains,
    tvl_usd: b.tvl_usd,
    change_7d: b.change_7d,
    listed_at: b.listed_at,
    age_days: b.age_days,
    tier: b.tier,
    implied_value_usd: b.implied_value_usd,
    bear_value_usd: b.bear_value_usd,
    bull_value_usd: b.bull_value_usd,
    airdrop_pool_usd: b.airdrop_pool_usd,
    yield_per_10k_usd: b.yield_per_10k_usd,
    early_score: b.early_score,
    conviction: b.conviction,
    model: b.model,
  }));

  const radar: RadarData = {
    model_version: MODEL_VERSION,
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    calibration,
    rows,
    live_peers: livePeers,
    excluded_samples: excludedSamples,
  };

  return { board, radar };
}

export function parseSnapshot(rawText: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SnapshotError('snapshot.json must be a JSON object');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.as_of)) {
    throw new SnapshotError('snapshot.json is missing a YYYY-MM-DD as_of field');
  }
  if (typeof obj.source !== 'string') throw new SnapshotError('snapshot.json is missing source');
  if (typeof obj.floor_usd !== 'number' || !Number.isSafeInteger(obj.floor_usd) || obj.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has invalid floor_usd');
  }
  if (!Array.isArray(obj.protocols)) throw new SnapshotError('snapshot.json is missing protocols[]');
  if (!Array.isArray(obj.watchlist) || obj.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json is missing watchlist[]');
  }

  const protocols: SnapshotProtocol[] = obj.protocols.map((item, idx) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new SnapshotError(`protocol[${idx}] is not an object`);
    }
    const p = item as Record<string, unknown>;
    if (
      typeof p.slug !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.tvl_usd !== 'number' ||
      !Number.isFinite(p.tvl_usd)
    ) {
      throw new SnapshotError(`protocol[${idx}] lacks slug, name, or finite tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });

  return {
    as_of: obj.as_of,
    source: obj.source,
    floor_usd: obj.floor_usd,
    protocols,
    watchlist: obj.watchlist as string[],
  };
}

export function validateBoard(board: readonly BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return `board row count ${board.length} must be in 100..4000`;
  }
  const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seenSlugs = new Set<string>();
  for (const row of board) {
    if (!snapSlugs.has(row.slug)) return `unknown slug ${row.slug}`;
    if (seenSlugs.has(row.slug)) return `duplicate slug ${row.slug}`;
    seenSlugs.add(row.slug);
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `invalid implied_value_usd for ${row.slug}: ${row.implied_value_usd}`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `invalid farm_steps count for ${row.slug}: ${row.farm_steps.length}`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `farm step length ${len} out of range on ${row.slug}`;
    }
  }
  for (const w of snapshot.watchlist) {
    if (!seenSlugs.has(w)) return `missing watchlist slug ${w}`;
  }
  for (let i = 0; i < board.length; i++) {
    if (board[i]!.rank !== i + 1) return `expected rank ${i + 1}, got ${board[i]!.rank}`;
    if (i > 0 && board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `rank ${i + 1} implied value exceeds rank ${i}`;
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share identical implied_value_usd';
  }
  return null;
}

export function serializeRadarScript(radar: RadarData): string {
  return `window.RADAR_DATA=${JSON.stringify(radar)};\n`;
}
