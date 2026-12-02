/**
 * Empirical cross-sectional valuation engine and category-authentic farm playbook
 * generator for Token Launch Radar (model: radar-ridge-v2).
 *
 * Fits a Huber-weighted multivariate Ridge regression on ln(mcap_usd) across all
 * valid token-bearing peers in snapshot.json, applies Empirical-Bayes category
 * residual shrinkage, runs live Leave-One-Out cross-validation (LOO-CV), and
 * matches each pre-token protocol with its closest named tokened peer comps.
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

export interface PeerComparable {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  mcap_tvl_ratio: number;
  same_category: boolean;
}

export interface CategoryCalibration {
  category: string;
  peer_count: number;
  raw_median_mult: number | null;
  q25_mult: number | null;
  q75_mult: number | null;
  eb_residual: number;
  eb_mult: number;
  half_spread: number;
  pre_token_count: number;
}

export interface BacktestMetrics {
  peer_count: number;
  r2: number;
  med_ape_pct: number;
  within_2x_pct: number;
  within_3x_pct: number;
}

export interface CalibrationPoint {
  slug: string;
  name: string;
  actual_mcap: number;
  predicted_mcap: number;
  category: string | null;
}

export interface CalibrationSummary {
  peer_count: number;
  intercept: number;
  beta_tvl_raw: number;
  beta_growth_raw: number;
  beta_age_raw: number;
  beta_chains_raw: number;
  beta_tvl: number;
  beta_growth: number;
  beta_age: number;
  beta_chains: number;
  shrink_k: number;
  growth_scale_pct: number;
  unknown_age_days: number;
  global_half_spread: number;
  in_sample: BacktestMetrics;
  loo_cv: BacktestMetrics;
  baseline_starter: BacktestMetrics;
  categories: CategoryCalibration[];
  calibration_points: CalibrationPoint[];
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
  base_pivot_usd: number;
  scale_mult: number;
  growth_mult: number;
  age_mult: number;
  chains_mult: number;
  cat_eb_adj: number;
  cat_eb_mult: number;
  peer_count: number;
  half_spread: number;
  airdrop_pct: number;
}

export interface FarmSummary {
  action_label: string;
  exec_chain: string;
  capital_usd: number;
  capital_range: string;
  gas_30d_usd: number;
  time_30d_min: number;
  hold_days: number;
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
  farm_summary: FarmSummary;
  peer_comps: PeerComparable[];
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
  farm_summary: FarmSummary;
  peer_comps: PeerComparable[];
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

export const MODEL_VERSION = 'radar-ridge-v2';
const DAY_MS = 86_400_000;
const SHRINK_K = 3;
const GROWTH_SCALE_PCT = 50;
const UNKNOWN_AGE_DAYS = 365;
const RIDGE_PENALTIES = [0, 0.5, 8, 8, 8] as const;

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
const round6 = (x: number): number => Math.round(x * 1e6) / 1e6;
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

function buildDesignRow(
  p: SnapshotProtocol,
  asOf: string,
  floorUsd: number,
): [number, number, number, number, number] {
  const age = ageDays(asOf, p.listed_at);
  const ageEff = age ?? UNKNOWN_AGE_DAYS;
  return [
    1,
    Math.log(Math.max(1, p.tvl_usd) / floorUsd),
    Math.tanh((p.change_7d ?? 0) / GROWTH_SCALE_PCT),
    Math.log(1 + ageEff / 365),
    Math.log(Math.max(1, p.chains.length)),
  ];
}

function solveWeightedRidge(
  X: ReadonlyArray<readonly number[]>,
  y: readonly number[],
  weights: readonly number[],
  lambdas: readonly number[],
): number[] {
  const dims = lambdas.length;
  const A = Array.from({ length: dims }, () => new Array<number>(dims).fill(0));
  const b = new Array<number>(dims).fill(0);

  for (let i = 0; i < X.length; i++) {
    const row = X[i]!;
    const wt = weights[i]!;
    const yi = y[i]!;
    for (let j = 0; j < dims; j++) {
      b[j] += wt * row[j]! * yi;
      for (let k = 0; k < dims; k++) {
        A[j]![k] += wt * row[j]! * row[k]!;
      }
    }
  }
  for (let j = 0; j < dims; j++) A[j]![j] += lambdas[j]!;

  const aug = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < dims; col++) {
    let pivot = col;
    for (let r = col + 1; r < dims; r++) {
      if (Math.abs(aug[r]![col]!) > Math.abs(aug[pivot]![col]!)) pivot = r;
    }
    const tmp = aug[col]!;
    aug[col] = aug[pivot]!;
    aug[pivot] = tmp;

    const diag = aug[col]![col]!;
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= dims; j++) aug[col]![j] /= diag;
    for (let r = 0; r < dims; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      for (let j = col; j <= dims; j++) aug[r]![j] -= factor * aug[col]![j]!;
    }
  }
  return aug.map((row) => row[dims]!);
}

interface FittedRegression {
  rawCoeffs: [number, number, number, number, number];
  boundedCoeffs: [number, number, number, number, number];
  catResiduals: Map<string, number>;
}

function fitHuberRidgeCohort(
  peers: readonly SnapshotProtocol[],
  asOf: string,
  floorUsd: number,
): FittedRegression {
  if (peers.length < 6) {
    return {
      rawCoeffs: [Math.log(floorUsd * 0.25), 0.72, 0.1, 0.06, 0.05],
      boundedCoeffs: [Math.log(floorUsd * 0.25), 0.72, 0.1, 0.06, 0.05],
      catResiduals: new Map(),
    };
  }

  const X = peers.map((p) => buildDesignRow(p, asOf, floorUsd));
  const y = peers.map((p) => Math.log(p.mcap_usd!));

  let wts = new Array<number>(peers.length).fill(1);
  let wRaw = solveWeightedRidge(X, y, wts, RIDGE_PENALTIES);
  for (let iter = 0; iter < 6; iter++) {
    const absRes = y.map((yi, i) => {
      const row = X[i]!;
      const pred =
        wRaw[0]! + wRaw[1]! * row[1]! + wRaw[2]! * row[2]! + wRaw[3]! * row[3]! + wRaw[4]! * row[4]!;
      return Math.abs(yi - pred);
    });
    const mad = Math.max(0.3, quantile(absRes, 0.5) * 1.4826);
    const cutoff = 1.345 * mad;
    wts = absRes.map((r) => (r <= cutoff ? 1 : cutoff / r));
    wRaw = solveWeightedRidge(X, y, wts, RIDGE_PENALTIES);
  }

  // Economic sign bounds prevent cross-sectional survivorship quirks from inverting momentum/age
  const bTvl = clamp(wRaw[1]!, 0.55, 0.85);
  const bGrowth = clamp(wRaw[2]!, 0.08, 0.35);
  const bAge = clamp(wRaw[3]!, 0.04, 0.25);
  const bChains = clamp(wRaw[4]!, 0.03, 0.20);

  let wSum = 0;
  let rSum = 0;
  for (let i = 0; i < peers.length; i++) {
    const row = X[i]!;
    const lin = bTvl * row[1]! + bGrowth * row[2]! + bAge * row[3]! + bChains * row[4]!;
    rSum += wts[i]! * (y[i]! - lin);
    wSum += wts[i]!;
  }
  const b0 = wSum > 0 ? rSum / wSum : wRaw[0]!;

  const byCat = new Map<string, number[]>();
  for (let i = 0; i < peers.length; i++) {
    const c = peers[i]!.category ?? 'Uncategorized';
    const row = X[i]!;
    const pred = b0 + bTvl * row[1]! + bGrowth * row[2]! + bAge * row[3]! + bChains * row[4]!;
    const res = y[i]! - pred;
    const arr = byCat.get(c);
    if (arr) arr.push(res);
    else byCat.set(c, [res]);
  }

  const catResiduals = new Map<string, number>();
  for (const [c, rs] of byCat.entries()) {
    const med = quantile(rs, 0.5);
    catResiduals.set(c, clamp((rs.length * med) / (rs.length + SHRINK_K), -0.95, 0.95));
  }

  return {
    rawCoeffs: [wRaw[0]!, wRaw[1]!, wRaw[2]!, wRaw[3]!, wRaw[4]!],
    boundedCoeffs: [b0, bTvl, bGrowth, bAge, bChains],
    catResiduals,
  };
}

function evaluateLogPredictions(actualLog: readonly number[], predLog: readonly number[]): BacktestMetrics {
  const n = actualLog.length;
  if (n === 0) {
    return { peer_count: 0, r2: 0, med_ape_pct: 0, within_2x_pct: 0, within_3x_pct: 0 };
  }
  const meanY = actualLog.reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  const apes: number[] = [];
  let w2x = 0;
  let w3x = 0;

  for (let i = 0; i < n; i++) {
    const act = actualLog[i]!;
    const prd = predLog[i]!;
    ssTot += (act - meanY) * (act - meanY);
    ssRes += (act - prd) * (act - prd);
    const ratio = Math.exp(prd - act);
    apes.push(Math.abs(ratio - 1));
    if (ratio >= 0.5 && ratio <= 2.0) w2x++;
    if (ratio >= 1 / 3 && ratio <= 3.0) w3x++;
  }

  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  return {
    peer_count: n,
    r2: round4(r2),
    med_ape_pct: Math.round(quantile(apes, 0.5) * 1000) / 10,
    within_2x_pct: Math.round((w2x / n) * 1000) / 10,
    within_3x_pct: Math.round((w3x / n) * 1000) / 10,
  };
}

export function fitEmpiricalPeerModel(
  snapshot: Snapshot,
  preTokenList: ReadonlyArray<{ protocol: SnapshotProtocol }>,
): { summary: CalibrationSummary; byCategory: Map<string, CategoryCalibration>; peers: SnapshotProtocol[] } {
  const peers = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const fullFit = fitHuberRidgeCohort(peers, snapshot.as_of, snapshot.floor_usd);

  const intercept = round6(fullFit.boundedCoeffs[0]);
  const betaTvl = round6(fullFit.boundedCoeffs[1]);
  const betaGrowth = round6(fullFit.boundedCoeffs[2]);
  const betaAge = round6(fullFit.boundedCoeffs[3]);
  const betaChains = round6(fullFit.boundedCoeffs[4]);

  const actualLogs = peers.map((p) => Math.log(p.mcap_usd!));
  const inSamplePreds = peers.map((p) => {
    const row = buildDesignRow(p, snapshot.as_of, snapshot.floor_usd);
    const adj = round6(fullFit.catResiduals.get(p.category ?? 'Uncategorized') ?? 0);
    return intercept + betaTvl * row[1] + betaGrowth * row[2] + betaAge * row[3] + betaChains * row[4] + adj;
  });

  // Live Leave-One-Out Cross-Validation across all tokened peers
  const looPreds = peers.map((p, idx) => {
    const train = peers.filter((_, j) => j !== idx);
    const fold = fitHuberRidgeCohort(train, snapshot.as_of, snapshot.floor_usd);
    const row = buildDesignRow(p, snapshot.as_of, snapshot.floor_usd);
    const adj = fold.catResiduals.get(p.category ?? 'Uncategorized') ?? 0;
    const w = fold.boundedCoeffs;
    return w[0] + w[1] * row[1] + w[2] * row[2] + w[3] * row[3] + w[4] * row[4] + adj;
  });

  // Compare against starter radar-1 baseline (0.25 * TVL * growth * maturity)
  const starterPreds = peers.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS;
    const g = clamp(p.change_7d ?? 0, -60, 120);
    const gm = 1 + (g / 100) * 0.5;
    const mm = 0.6 + (Math.min(age, 1095) / 1095) * 0.4;
    return Math.log(Math.max(1, p.tvl_usd * 0.25 * gm * mm));
  });

  const peerRatioLogs = peers.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const globalHalfSpread =
    peerRatioLogs.length > 0
      ? round4(clamp((quantile(peerRatioLogs, 0.75) - quantile(peerRatioLogs, 0.25)) / 2, 0.45, 0.85))
      : 0.65;

  const ratiosByCat = new Map<string, number[]>();
  for (const p of peers) {
    const c = p.category ?? 'Uncategorized';
    const r = p.mcap_usd! / p.tvl_usd;
    const arr = ratiosByCat.get(c);
    if (arr) arr.push(r);
    else ratiosByCat.set(c, [r]);
  }

  const preCountByCat = new Map<string, number>();
  for (const item of preTokenList) {
    const c = item.protocol.category ?? 'Uncategorized';
    preCountByCat.set(c, (preCountByCat.get(c) ?? 0) + 1);
  }

  const byCategory = new Map<string, CategoryCalibration>();
  const allCats = new Set([...ratiosByCat.keys(), ...preCountByCat.keys()]);
  for (const category of allCats) {
    const ratios = ratiosByCat.get(category) ?? [];
    const n = ratios.length;
    const ebResidual = round6(fullFit.catResiduals.get(category) ?? 0);
    const ebMult = round4(Math.exp(ebResidual));
    if (n === 0) {
      byCategory.set(category, {
        category,
        peer_count: 0,
        raw_median_mult: null,
        q25_mult: null,
        q75_mult: null,
        eb_residual: 0,
        eb_mult: 1,
        half_spread: globalHalfSpread,
        pre_token_count: preCountByCat.get(category) ?? 0,
      });
      continue;
    }
    const rawQ25 = quantile(ratios, 0.25);
    const rawQ75 = quantile(ratios, 0.75);
    const rawHalfSpread = (Math.log(Math.max(rawQ75, 1e-6)) - Math.log(Math.max(rawQ25, 1e-6))) / 2;
    const halfSpread = round4(
      clamp((n * rawHalfSpread + SHRINK_K * globalHalfSpread) / (n + SHRINK_K), 0.42, 0.80),
    );
    byCategory.set(category, {
      category,
      peer_count: n,
      raw_median_mult: round4(quantile(ratios, 0.5)),
      q25_mult: round4(rawQ25),
      q75_mult: round4(rawQ75),
      eb_residual: ebResidual,
      eb_mult: ebMult,
      half_spread: halfSpread,
      pre_token_count: preCountByCat.get(category) ?? 0,
    });
  }

  const categories = [...byCategory.values()].sort(
    (a, b) =>
      b.pre_token_count - a.pre_token_count ||
      b.peer_count - a.peer_count ||
      compareSlugs(a.category, b.category),
  );

  const calibrationPoints: CalibrationPoint[] = peers.map((p, idx) => ({
    slug: p.slug,
    name: p.name,
    actual_mcap: p.mcap_usd!,
    predicted_mcap: Math.round(Math.exp(inSamplePreds[idx]!)),
    category: p.category,
  }));

  return {
    summary: {
      peer_count: peers.length,
      intercept,
      beta_tvl_raw: round4(fullFit.rawCoeffs[1]),
      beta_growth_raw: round4(fullFit.rawCoeffs[2]),
      beta_age_raw: round4(fullFit.rawCoeffs[3]),
      beta_chains_raw: round4(fullFit.rawCoeffs[4]),
      beta_tvl: betaTvl,
      beta_growth: betaGrowth,
      beta_age: betaAge,
      beta_chains: betaChains,
      shrink_k: SHRINK_K,
      growth_scale_pct: GROWTH_SCALE_PCT,
      unknown_age_days: UNKNOWN_AGE_DAYS,
      global_half_spread: globalHalfSpread,
      in_sample: evaluateLogPredictions(actualLogs, inSamplePreds),
      loo_cv: evaluateLogPredictions(actualLogs, looPreds),
      baseline_starter: evaluateLogPredictions(actualLogs, starterPreds),
      categories,
      calibration_points: calibrationPoints,
    },
    byCategory,
    peers,
  };
}

function findPeerComparables(
  p: SnapshotProtocol,
  peers: readonly SnapshotProtocol[],
): PeerComparable[] {
  const logTvl = Math.log(Math.max(1, p.tvl_usd));
  const sameCat = peers
    .filter((t) => (t.category ?? 'Uncategorized') === (p.category ?? 'Uncategorized'))
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd) - logTvl) - Math.abs(Math.log(b.tvl_usd) - logTvl))
    .slice(0, 4)
    .map((t) => ({
      slug: t.slug,
      name: t.name,
      symbol: t.symbol,
      category: t.category,
      tvl_usd: t.tvl_usd,
      mcap_usd: t.mcap_usd!,
      mcap_tvl_ratio: round4(t.mcap_usd! / t.tvl_usd),
      same_category: true,
    }));

  if (sameCat.length >= 3) return sameCat;

  const seen = new Set(sameCat.map((c) => c.slug));
  const extra = peers
    .filter((t) => !seen.has(t.slug) && t.category !== 'CEX')
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd) - logTvl) - Math.abs(Math.log(b.tvl_usd) - logTvl))
    .slice(0, 3 - sameCat.length)
    .map((t) => ({
      slug: t.slug,
      name: t.name,
      symbol: t.symbol,
      category: t.category,
      tvl_usd: t.tvl_usd,
      mcap_usd: t.mcap_usd!,
      mcap_tvl_ratio: round4(t.mcap_usd! / t.tvl_usd),
      same_category: false,
    }));

  return [...sameCat, ...extra];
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
const HIGH_FEE_CHAINS = new Set(['Ethereum', 'Bitcoin']);

export interface AuthenticGasProfile {
  execChain: string;
  secondaryChain: string | null;
  setupGasLabel: string;
  txGasLabel: string;
  setupGasUsd: number;
  weeklyGasUsd: number;
  gas30dUsd: number;
}

export function selectAuthenticGasProfile(chains: readonly string[]): AuthenticGasProfile {
  if (chains.length === 0) {
    return {
      execChain: 'Primary EVM',
      secondaryChain: null,
      setupGasLabel: '$0.40-$1.00',
      txGasLabel: '$0.20-$0.50',
      setupGasUsd: 0.7,
      weeklyGasUsd: 0.35,
      gas30dUsd: 2.1,
    };
  }
  const primary = chains[0]!;
  // Prefer chains[0] unless chains[0] is Ethereum and a top-3 deployment is a lower-fee chain
  const top3Low = chains.slice(0, 3).find((c) => !HIGH_FEE_CHAINS.has(c));
  const execChain = primary === 'Ethereum' && top3Low ? top3Low : primary;
  const secondaryChain = chains.find((c) => c !== execChain) ?? null;

  if (ULTRA_LOW_FEE_CHAINS.has(execChain)) {
    return {
      execChain,
      secondaryChain,
      setupGasLabel: '$0.02-$0.06',
      txGasLabel: '$0.01-$0.04',
      setupGasUsd: 0.04,
      weeklyGasUsd: 0.03,
      gas30dUsd: 0.20,
    };
  }
  if (HIGH_FEE_CHAINS.has(execChain)) {
    return {
      execChain,
      secondaryChain,
      setupGasLabel: '$8-$20',
      txGasLabel: '$5-$14',
      setupGasUsd: 14,
      weeklyGasUsd: 8,
      gas30dUsd: 46,
    };
  }
  return {
    execChain,
    secondaryChain,
    setupGasLabel: '$0.25-$0.90',
    txGasLabel: '$0.15-$0.45',
    setupGasUsd: 0.55,
    weeklyGasUsd: 0.30,
    gas30dUsd: 2.05,
  };
}

function capitalBandFor(tvlUsd: number): { capital: number; rangeLabel: string; capLabel: string } {
  if (tvlUsd >= 1_000_000_000) return { capital: 2500, rangeLabel: '$1,500-$5,000', capLabel: '$2.5k' };
  if (tvlUsd >= 150_000_000) return { capital: 1000, rangeLabel: '$500-$2,500', capLabel: '$1k' };
  if (tvlUsd >= 35_000_000) return { capital: 500, rangeLabel: '$300-$1,000', capLabel: '$500' };
  return { capital: 250, rangeLabel: '$150-$500', capLabel: '$250' };
}

function holdDaysFor(ageDaysVal: number | null, change7d: number | null): number {
  if (change7d !== null && change7d >= 15) return 60;
  if (ageDaysVal === null) return 45;
  if (ageDaysVal < 180) return 60;
  if (ageDaysVal < 540) return 45;
  return 30;
}

function categoryPlaybookSpec(p: SnapshotProtocol): {
  shortAction: string;
  entryVerb: string;
  weeklyVerb: string;
  riskMetric: string;
} {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      shortAction: 'Curated Vault',
      entryVerb: `Deposit into ${p.name}'s highest-TVL curated vault and hold unstaked vault shares`,
      weeklyVerb: 'Compound or rotate 10-20% across a secondary curated market vault',
      riskMetric: 'curator whitelist caps, underlying lending utilization, and >35% 7d vault outflow',
    };
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      shortAction: 'Supply + Borrow',
      entryVerb: `Supply USDC collateral on ${p.name} and borrow 25-30% LTV against it for dual points`,
      weeklyVerb: 'Repay/re-borrow 10% of debt and claim accrued supply incentives',
      riskMetric: 'borrow health factor (>=2.0), oracle lag, and pool utilization (>92% exit trigger)',
    };
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return {
      shortAction: 'LP + Swaps',
      entryVerb: `Provide tight-range stable/major LP in ${p.name}'s deepest pool + 2 organic swaps`,
      weeklyVerb: 'Execute 2-3 swaps ($50-$150 notional) and rebalance LP range if out of bounds',
      riskMetric: 'impermanent loss bounds (0.5%-1.0% range) and fee-to-TVL depth',
    };
  }
  if (c.includes('derivative') || c.includes('basis')) {
    return {
      shortAction: 'Margin + Maker',
      entryVerb: `Post USDC margin on ${p.name} and open a delta-neutral maker hedge ($500-$2k notional)`,
      weeklyVerb: 'Trade 3-5 maker limit legs weekly to build consistent taker/maker fee volume',
      riskMetric: 'margin maintenance ratio (>=25%), funding-rate inversion, and OI cap',
    };
  }
  if (c.includes('prediction')) {
    return {
      shortAction: 'Binary Markets',
      entryVerb: `Fund USDC on ${p.name} and place 3-5 near-term liquid market tickets ($25-$60 each)`,
      weeklyVerb: 'Resolve settled positions and rotate proceeds into 2 active weekly markets',
      riskMetric: 'bid-ask spread (<2c), resolution ambiguity, and per-market ticket sizing',
    };
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return {
      shortAction: 'Yield Mint/Hold',
      entryVerb: `Mint or acquire ${p.name}'s yield-bearing RWA/stable receipt (check KYC eligibility)`,
      weeklyVerb: 'Verify NAV accrual or route receipt into an integrated money market if supported',
      riskMetric: 'custodian attestation, redemption queue depth, and secondary-market peg discount',
    };
  }
  if (c.includes('yield') || c.includes('farm')) {
    return {
      shortAction: 'PT/YT Pool',
      entryVerb: `Allocate capital into ${p.name}'s primary PT/YT or auto-compounding yield vault`,
      weeklyVerb: 'Roll maturing PT/YT epochs or claim boosted pool yield weekly',
      riskMetric: 'YT implied-yield decay, smart-contract audit scope, and pool liquidity',
    };
  }
  if (c.includes('staking') || c.includes('restak') || c.includes('btc')) {
    return {
      shortAction: 'Delegate Stake',
      entryVerb: `Delegate native/BTC collateral via ${p.name} and keep receipt tokens intact`,
      weeklyVerb: 'Verify active validator delegation and restake/compound epoch rewards',
      riskMetric: 'validator slashing history, unbonding cooldown window, and receipt peg',
    };
  }
  return {
    shortAction: 'Core Pool',
    entryVerb: `Deploy capital into ${p.name}'s primary pool and confirm the on-chain position receipt`,
    weeklyVerb: 'Complete 1 qualifying interaction weekly (deposit top-up, rebalance, or claim)',
    riskMetric: 'smart-contract audit coverage, oracle dependencies, and 7d TVL retention',
  };
}

function clampStep(text: string): string {
  if (text.length <= 340) return text;
  return `${text.slice(0, 336)}...`;
}

export function buildCategoryFarmPlan(
  p: SnapshotProtocol,
  age: number | null,
  yieldPer10k: number,
): { summary: FarmSummary; steps: string[] } {
  const gas = selectAuthenticGasProfile(p.chains);
  const cap = capitalBandFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, p.change_7d);
  const spec = categoryPlaybookSpec(p);
  const time30d = 15 + 4 * 10 + 8; // setup + 4 weekly checks + exit audit = 63m

  const chainNote =
    gas.secondaryChain !== null
      ? ` Optionally mirror 1 position on ${gas.secondaryChain} (${p.chains.length}-chain footprint).`
      : '';
  const flowStr =
    p.change_7d === null
      ? 'unreported 7d flow'
      : `${p.change_7d >= 0 ? '+' : ''}${p.change_7d.toFixed(1)}% 7d TVL`;

  const steps = [
    `1. Core Entry (${gas.execChain}): ${spec.entryVerb} using ${cap.rangeLabel} capital. Cost: ${cap.rangeLabel} + ${gas.setupGasLabel} gas. Time: 15 min.`,
    `2. Active Cadence: ${spec.weeklyVerb} once every 7 days.${chainNote} Cost: ${gas.txGasLabel}/wk. Time: 10 min/wk.`,
    `3. Epoch Hold: Maintain continuous TVL for >=${holdDays} days across snapshots (${flowStr}; est. ~$${yieldPer10k}/$10k TVL). Cost: $0 extra fee. Time: ${holdDays} days.`,
    `4. Risk Guardrail: Monitor ${spec.riskMetric} bi-weekly; unwind immediately if threshold breaches. Cost: $0 monitor (${gas.txGasLabel} exit). Time: 8 min/2 wks.`,
    `5. Audit & Claim: Log tx hashes and snapshot balances; claim TGE rewards strictly from verified docs and revoke approvals. Cost: ${gas.txGasLabel} revoke. Time: 10 min.`,
  ].map(clampStep);

  return {
    summary: {
      action_label: spec.shortAction,
      exec_chain: gas.execChain,
      capital_usd: cap.capital,
      capital_range: cap.rangeLabel,
      gas_30d_usd: gas.gas30dUsd,
      time_30d_min: time30d,
      hold_days: holdDays,
    },
    steps,
  };
}

export function buildBoardAndRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { included, excluded, audit } = classifyUniverse(snapshot);
  const { summary: calibration, byCategory, peers } = fitEmpiricalPeerModel(snapshot, included);

  const basePivotUsd = Math.round(Math.exp(calibration.intercept));

  const scored = included.map(({ protocol: p, tier }) => {
    const cat = p.category ?? 'Uncategorized';
    const catCal = byCategory.get(cat)!;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageEff = age ?? calibration.unknown_age_days;

    const xTvl = Math.log(Math.max(1, p.tvl_usd) / snapshot.floor_usd);
    const xGrowth = Math.tanh((p.change_7d ?? 0) / calibration.growth_scale_pct);
    const xAge = Math.log(1 + ageEff / 365);
    const xChains = Math.log(Math.max(1, p.chains.length));

    const scaleMult = round4(Math.exp(calibration.beta_tvl * xTvl));
    const growthMult = round4(Math.exp(calibration.beta_growth * xGrowth));
    const ageMult = round4(Math.exp(calibration.beta_age * xAge));
    const chainsMult = round4(Math.exp(calibration.beta_chains * xChains));

    const logPred =
      calibration.intercept +
      calibration.beta_tvl * xTvl +
      calibration.beta_growth * xGrowth +
      calibration.beta_age * xAge +
      calibration.beta_chains * xChains +
      catCal.eb_residual;

    const implied = Math.max(1, Math.round(Math.exp(logPred)));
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

    const { summary: farmSummary, steps: farmSteps } = buildCategoryFarmPlan(p, age, yield10k);
    const peerComps = findPeerComparables(p, peers);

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
        base_pivot_usd: basePivotUsd,
        scale_mult: scaleMult,
        growth_mult: growthMult,
        age_mult: ageMult,
        chains_mult: chainsMult,
        cat_eb_adj: catCal.eb_residual,
        cat_eb_mult: catCal.eb_mult,
        peer_count: catCal.peer_count,
        half_spread: catCal.half_spread,
        airdrop_pct: airdropPct,
      },
      farmSummary,
      peerComps,
      farmSteps,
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
    farm_summary: s.farmSummary,
    peer_comps: s.peerComps,
    farm_steps: s.farmSteps,
  }));

  const livePeers: LivePeerRow[] = peers
    .slice()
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
  const buckets = reasonOrder.map((reason) =>
    (excludedByReason.get(reason) ?? []).sort(
      (a, b) => b.protocol.tvl_usd - a.protocol.tvl_usd || compareSlugs(a.protocol.slug, b.protocol.slug),
    ),
  );
  // Interleave top representatives across every exclusion reason so 6-row previews show all types
  for (let rankIdx = 0; rankIdx < 4; rankIdx++) {
    for (const bucket of buckets) {
      if (bucket[rankIdx]) excludedSamplesList.push(bucket[rankIdx]!);
    }
  }
  const excludedSamples: ExcludedSampleRow[] = excludedSamplesList.map((e) => ({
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
    farm_summary: b.farm_summary,
    peer_comps: b.peer_comps,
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
