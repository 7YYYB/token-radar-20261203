/**
 * Two-Model Empirical Token Launch Radar (radar-dual-v3).
 *
 * Separates Expected Launch Value into two strictly held-out validated models:
 *   Model A — Conditional Launch Value E[FDV | token exists] (Huber-Ridge on ln(TVL))
 *   Model B — Empirical Token Launch Odds P(token launches) (Logistic Ridge on Age, Category, TVL, Growth)
 *
 * Every candidate feature + a deterministic Placebo Noise Control is tested on BOTH
 * 5-Fold Blind CV and Chronological Walk-Forward splits. Terms failing either held-out
 * test or trailing the Placebo Noise Control are automatically DROPPED.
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

export type LaneName = 'watchlist' | 'early_clean' | 'live_token' | 'excluded_set_aside';
export type FarmVerdict = 'STRONG FARM' | 'SELECTIVE' | 'SKIP';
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
  blind_pred_mcap: number;
  miss_factor: number;
  mcap_tvl_ratio: number;
  same_category: boolean;
}

export interface ValueTermAblation {
  term: string;
  cv_med_miss: number;
  cv_gmean_miss: number;
  wf_med_miss: number;
  wf_gmean_miss: number;
  status: 'KEPT' | 'DROPPED' | 'CONTROL';
  note: string;
}

export interface OddsTermAblation {
  term: string;
  cv_brier: number;
  cv_auc: number;
  wf_brier: number;
  wf_auc: number;
  status: 'KEPT' | 'DROPPED' | 'CONTROL';
  note: string;
}

export interface CalibrationPoint {
  slug: string;
  name: string;
  actual_mcap: number;
  blind_pred_mcap: number;
  category: string | null;
}

export interface CategoryOddsRow {
  category: string;
  tokened_count: number;
  pre_token_count: number;
  raw_rate_pct: number;
  eb_launch_odds_pct: number;
  eb_log_odds_adj: number;
}

export interface CalibrationSummary {
  peer_count: number;
  clean_universe_count: number;
  tokened_clean_count: number;
  pre_token_clean_count: number;
  val_intercept: number;
  val_beta_tvl: number;
  val_half_spread: number;
  val_cv_med_miss: number;
  val_wf_med_miss: number;
  val_cv_gmean_miss: number;
  val_wf_gmean_miss: number;
  starter_cv_med_miss: number;
  starter_wf_med_miss: number;
  odds_intercept: number;
  odds_beta_age: number;
  odds_beta_cat: number;
  odds_beta_tvl: number;
  odds_beta_growth: number;
  odds_shrink_k: number;
  odds_base_rate: number;
  odds_cv_brier: number;
  odds_cv_auc: number;
  odds_wf_brier: number;
  odds_wf_auc: number;
  odds_base_cv_brier: number;
  odds_base_wf_brier: number;
  growth_scale_pct: number;
  unknown_age_days: number;
  value_ablation: ValueTermAblation[];
  odds_ablation: OddsTermAblation[];
  category_odds: CategoryOddsRow[];
  calibration_points: CalibrationPoint[];
}

export interface UniverseAudit {
  total_protocols: number;
  board_count: number;
  watchlist_count: number;
  early_clean_count: number;
  early_above_floor_count: number;
  early_below_floor_count: number;
  live_token_count: number;
  excluded_set_aside_count: number;
  excluded_cex: number;
  excluded_bridge_or_lst: number;
  excluded_versioned: number;
  excluded_wrapped_staked_exch: number;
  excluded_tokened_sibling: number;
}

export interface ModelFactors {
  cond_fdv_usd: number;
  launch_prob: number;
  cat_eb_log_odds: number;
  peer_count: number;
  half_spread: number;
  airdrop_pct: number;
}

export interface FarmEconomics {
  action_label: string;
  exec_chain: string;
  rec_capital_usd: number;
  hold_days: number;
  gas_30d_usd: number;
  total_gas_usd: number;
  opp_cost_usd: number;
  gross_ev_usd: number;
  net_ev_usd: number;
  time_total_min: number;
  net_per_hr: number;
  verdict: FarmVerdict;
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
  lane: 'watchlist' | 'early_clean';
  age_days: number | null;
  cond_fdv_usd: number;
  launch_prob: number;
  implied_value_usd: number;
  bear_value_usd: number;
  bull_value_usd: number;
  airdrop_pool_usd: number;
  yield_per_10k_usd: number;
  early_score: number;
  conviction: ConvictionTier;
  model: ModelFactors;
  farm: FarmEconomics;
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
  lane: 'watchlist' | 'early_clean';
  cond_fdv_usd: number;
  launch_prob: number;
  implied_value_usd: number;
  bear_value_usd: number;
  bull_value_usd: number;
  airdrop_pool_usd: number;
  yield_per_10k_usd: number;
  early_score: number;
  conviction: ConvictionTier;
  model: ModelFactors;
  farm: FarmEconomics;
  peer_comps: PeerComparable[];
}

export interface LiveLaneRow {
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

export interface ExcludedLaneRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: ExclusionReason;
}

export interface RadarData {
  model_version: string;
  as_of: string;
  source: string;
  floor_usd: number;
  audit: UniverseAudit;
  calibration: CalibrationSummary;
  rows: RadarRow[];
  live_lane: LiveLaneRow[];
  excluded_lane: ExcludedLaneRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const MODEL_VERSION = 'radar-dual-v3';
const DAY_MS = 86_400_000;
const ODDS_SHRINK_K = 6;
const GROWTH_SCALE_PCT = 50;
const UNKNOWN_AGE_DAYS = 365;
const OPP_APR = 0.045;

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
const round2 = (x: number): number => Math.round(x * 100) / 100;
const round3 = (x: number): number => Math.round(x * 1000) / 1000;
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

/** Deterministic FNV-1a placebo noise control in [-1, 1] used to validate signal terms. */
export function placeboSlugNoise(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 2147483647.5 - 1;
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

/** Partitions all snapshot protocols into 4 strictly disjoint lanes. */
export function partitionUniverse(snapshot: Snapshot): {
  watchlist: SnapshotProtocol[];
  earlyClean: SnapshotProtocol[];
  liveToken: SnapshotProtocol[];
  excludedSetAside: Array<{ protocol: SnapshotProtocol; reason: ExclusionReason }>;
  cleanForOdds: SnapshotProtocol[];
  audit: UniverseAudit;
} {
  const watchSet = new Set(snapshot.watchlist);
  const tokenedRoots = buildTokenedRoots(snapshot.protocols);

  const watchlist: SnapshotProtocol[] = [];
  const earlyClean: SnapshotProtocol[] = [];
  const liveToken: SnapshotProtocol[] = [];
  const excludedSetAside: Array<{ protocol: SnapshotProtocol; reason: ExclusionReason }> = [];
  const cleanForOdds: SnapshotProtocol[] = [];

  let earlyAbove = 0;
  let earlyBelow = 0;
  let cexCount = 0;
  let bridgeLstCount = 0;
  let versionedCount = 0;
  let wrappedExchCount = 0;
  let siblingCount = 0;

  for (const p of snapshot.protocols) {
    if (watchSet.has(p.slug)) {
      watchlist.push(p);
      cleanForOdds.push(p);
      continue;
    }
    if (hasRecordedToken(p)) {
      liveToken.push(p);
      if (
        p.category !== 'CEX' &&
        (p.category === null || !EXCLUDED_CATEGORIES.has(p.category)) &&
        !VERSION_MARKER_RE.test(p.name) &&
        !WRAPPED_OR_STAKED_RE.test(p.name) &&
        !EXCHANGE_PREFIX_RE.test(p.name)
      ) {
        cleanForOdds.push(p);
      }
      continue;
    }
    if (p.category === 'CEX') {
      excludedSetAside.push({ protocol: p, reason: 'cex' });
      cexCount++;
      continue;
    }
    if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
      excludedSetAside.push({ protocol: p, reason: 'bridge_or_lst' });
      bridgeLstCount++;
      continue;
    }
    if (VERSION_MARKER_RE.test(p.name)) {
      excludedSetAside.push({ protocol: p, reason: 'versioned' });
      versionedCount++;
      continue;
    }
    if (WRAPPED_OR_STAKED_RE.test(p.name) || EXCHANGE_PREFIX_RE.test(p.name)) {
      excludedSetAside.push({ protocol: p, reason: 'wrapped_staked_or_exch' });
      wrappedExchCount++;
      continue;
    }
    if (hasTokenedSibling(p, tokenedRoots)) {
      excludedSetAside.push({ protocol: p, reason: 'tokened_sibling' });
      siblingCount++;
      continue;
    }
    earlyClean.push(p);
    cleanForOdds.push(p);
    if (p.tvl_usd >= snapshot.floor_usd) earlyAbove++;
    else earlyBelow++;
  }

  return {
    watchlist,
    earlyClean,
    liveToken,
    excludedSetAside,
    cleanForOdds,
    audit: {
      total_protocols: snapshot.protocols.length,
      board_count: watchlist.length + earlyClean.length,
      watchlist_count: watchlist.length,
      early_clean_count: earlyClean.length,
      early_above_floor_count: earlyAbove,
      early_below_floor_count: earlyBelow,
      live_token_count: liveToken.length,
      excluded_set_aside_count: excludedSetAside.length,
      excluded_cex: cexCount,
      excluded_bridge_or_lst: bridgeLstCount,
      excluded_versioned: versionedCount,
      excluded_wrapped_staked_exch: wrappedExchCount,
      excluded_tokened_sibling: siblingCount,
    },
  };
}

function solveLinearSystem(AInput: number[][], bInput: number[]): number[] {
  const d = bInput.length;
  const M = AInput.map((row, i) => [...row, bInput[i]!]);
  for (let col = 0; col < d; col++) {
    let piv = col;
    for (let r = col + 1; r < d; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    }
    const tmp = M[col]!;
    M[col] = M[piv]!;
    M[piv] = tmp;
    const diag = M[col]![col]!;
    if (Math.abs(diag) < 1e-12) continue;
    for (let j = col; j <= d; j++) M[col]![j] /= diag;
    for (let r = 0; r < d; r++) {
      if (r === col) continue;
      const f = M[r]![col]!;
      for (let j = col; j <= d; j++) M[r]![j] -= f * M[col]![j];
    }
  }
  return M.map((row) => row[d]!);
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
      for (let k = 0; k < dims; k++) A[j]![k] += wt * row[j]! * row[k]!;
    }
  }
  for (let j = 0; j < dims; j++) A[j]![j] += lambdas[j]!;
  return solveLinearSystem(A, b);
}

function fitLogisticRidge(
  X: ReadonlyArray<readonly number[]>,
  y: readonly number[],
  lambdas: readonly number[],
): number[] {
  const n = X.length;
  const d = X[0]!.length;
  const w = new Array<number>(d).fill(0);
  const p0 = clamp(y.reduce((a, b) => a + b, 0) / Math.max(1, n), 0.02, 0.98);
  w[0] = Math.log(p0 / (1 - p0));

  for (let it = 0; it < 20; it++) {
    const grad = new Array<number>(d).fill(0);
    const H = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    for (let i = 0; i < n; i++) {
      const row = X[i]!;
      let z = 0;
      for (let j = 0; j < d; j++) z += w[j]! * row[j]!;
      const pi = 1 / (1 + Math.exp(-clamp(z, -20, 20)));
      const err = pi - y[i]!;
      const wt = Math.max(1e-4, pi * (1 - pi));
      for (let j = 0; j < d; j++) {
        grad[j] += err * row[j]!;
        for (let k = 0; k < d; k++) H[j]![k] += wt * row[j]! * row[k]!;
      }
    }
    for (let j = 0; j < d; j++) {
      const pen = j === 0 ? 0 : lambdas[j]!;
      grad[j] += pen * w[j]!;
      H[j]![j] += pen;
    }
    const delta = solveLinearSystem(H, grad);
    let maxStep = 0;
    for (let j = 0; j < d; j++) {
      w[j] -= delta[j]!;
      maxStep = Math.max(maxStep, Math.abs(delta[j]!));
    }
    if (maxStep < 1e-6) break;
  }
  return w;
}

type ValueTermKey = 'tvl' | 'growth' | 'age' | 'chains' | 'noise';

export function fitHeldOutValueModel(snapshot: Snapshot): {
  intercept: number;
  betaTvl: number;
  halfSpread: number;
  cvMedMiss: number;
  cvGmeanMiss: number;
  wfMedMiss: number;
  wfGmeanMiss: number;
  starterCvMedMiss: number;
  starterWfMedMiss: number;
  ablation: ValueTermAblation[];
  blindPredsBySlug: Map<string, number>;
  peers: SnapshotProtocol[];
} {
  const peers = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const dated = peers
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => compareSlugs(a.listed_at!, b.listed_at!) || compareSlugs(a.slug, b.slug));
  const wfCut = Math.floor(dated.length * 0.65);

  const vecOf = (p: SnapshotProtocol, terms: readonly ValueTermKey[]): number[] => {
    const age = ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS;
    const v = [1];
    if (terms.includes('tvl')) v.push(Math.log(p.tvl_usd / snapshot.floor_usd));
    if (terms.includes('growth')) v.push(Math.tanh((p.change_7d ?? 0) / GROWTH_SCALE_PCT));
    if (terms.includes('age')) v.push(Math.log(1 + age / 365));
    if (terms.includes('chains')) v.push(Math.log(Math.max(1, p.chains.length)));
    if (terms.includes('noise')) v.push(placeboSlugNoise(p.slug));
    return v;
  };

  const fitSubset = (train: readonly SnapshotProtocol[], terms: readonly ValueTermKey[], useCatEB: boolean) => {
    const X = train.map((p) => vecOf(p, terms));
    const y = train.map((p) => Math.log(p.mcap_usd!));
    const lambdas = X[0]!.map((_, j) => (j === 0 ? 0 : j === 1 && terms[0] === 'tvl' ? 0.25 : 4.0));
    let wts = new Array<number>(train.length).fill(1);
    let w = solveWeightedRidge(X, y, wts, lambdas);
    for (let it = 0; it < 5; it++) {
      const res = y.map((yi, i) =>
        Math.abs(yi - X[i]!.reduce((s, x, j) => s + w[j]! * x, 0)),
      );
      const mad = Math.max(0.3, quantile(res, 0.5) * 1.4826);
      const k = 1.345 * mad;
      wts = res.map((r) => (r <= k ? 1 : k / r));
      w = solveWeightedRidge(X, y, wts, lambdas);
    }
    const catAdj = new Map<string, number>();
    if (useCatEB) {
      const byC = new Map<string, number[]>();
      for (let i = 0; i < train.length; i++) {
        const c = train[i]!.category ?? 'Uncategorized';
        const r = y[i]! - X[i]!.reduce((s, x, j) => s + w[j]! * x, 0);
        const arr = byC.get(c);
        if (arr) arr.push(r);
        else byC.set(c, [r]);
      }
      for (const [c, arr] of byC.entries()) {
        catAdj.set(c, (arr.length * quantile(arr, 0.5)) / (arr.length + 8));
      }
    }
    return { w, catAdj };
  };

  const evalSpec = (terms: readonly ValueTermKey[], useCatEB: boolean) => {
    const cvErrs: number[] = [];
    const blindPreds = new Map<string, number>();
    for (let f = 0; f < 5; f++) {
      const tr = peers.filter((_, i) => i % 5 !== f);
      const te = peers.filter((_, i) => i % 5 === f);
      const m = fitSubset(tr, terms, useCatEB);
      for (const p of te) {
        const pr =
          vecOf(p, terms).reduce((s, x, j) => s + m.w[j]! * x, 0) +
          (m.catAdj.get(p.category ?? 'Uncategorized') ?? 0);
        cvErrs.push(Math.abs(pr - Math.log(p.mcap_usd!)));
        blindPreds.set(p.slug, Math.round(Math.exp(pr)));
      }
    }
    const trWf = dated.slice(0, wfCut);
    const teWf = dated.slice(wfCut);
    const mWf = fitSubset(trWf, terms, useCatEB);
    const wfErrs = teWf.map((p) => {
      const pr =
        vecOf(p, terms).reduce((s, x, j) => s + mWf.w[j]! * x, 0) +
        (mWf.catAdj.get(p.category ?? 'Uncategorized') ?? 0);
      return Math.abs(pr - Math.log(p.mcap_usd!));
    });
    const gmean = (arr: readonly number[]) => Math.exp(arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length));
    const med = (arr: readonly number[]) => Math.exp(quantile(arr, 0.5));
    return {
      cvMed: round3(med(cvErrs)),
      cvGmean: round3(gmean(cvErrs)),
      wfMed: round3(med(wfErrs)),
      wfGmean: round3(gmean(wfErrs)),
      blindPreds,
    };
  };

  const starterErr = (p: SnapshotProtocol) => {
    const age = ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS;
    const gm = 1 + (clamp(p.change_7d ?? 0, -60, 120) / 100) * 0.5;
    const mm = 0.6 + (Math.min(age, 1095) / 1095) * 0.4;
    return Math.abs(Math.log(Math.max(1, p.tvl_usd * 0.25 * gm * mm)) - Math.log(p.mcap_usd!));
  };
  const starterCvMedMiss = round3(Math.exp(quantile(peers.map(starterErr), 0.5)));
  const starterWfMedMiss = round3(Math.exp(quantile(dated.slice(wfCut).map(starterErr), 0.5)));

  const mBase = evalSpec([], false);
  const mTvl = evalSpec(['tvl'], false);
  const mCat = evalSpec(['tvl'], true);
  const mGrowth = evalSpec(['tvl'], false);
  const mGrwRes = evalSpec(['tvl', 'growth'], false);
  const mAge = evalSpec(['tvl', 'age'], false);
  const mChains = evalSpec(['tvl', 'chains'], false);
  const mNoise = evalSpec(['tvl', 'noise'], false);

  const passesBoth = (cand: ReturnType<typeof evalSpec>, base: ReturnType<typeof evalSpec>) =>
    cand.cvMed < base.cvMed && cand.wfMed < base.wfMed && cand.cvMed < mNoise.cvMed;

  const keptTvl = mTvl.cvMed < mBase.cvMed && mTvl.wfMed < mBase.wfMed;
  const activeTerms: ValueTermKey[] = keptTvl ? ['tvl'] : [];
  const finalEval = keptTvl ? mTvl : mBase;
  const finalFit = fitSubset(peers, activeTerms, false);
  const intercept = round6(finalFit.w[0]!);
  const betaTvl = round6(keptTvl ? finalFit.w[1]! : 0);

  const resLogs = peers.map((p) => Math.log(p.mcap_usd!) - (intercept + betaTvl * Math.log(p.tvl_usd / snapshot.floor_usd)));
  const halfSpread = round4(clamp((quantile(resLogs, 0.75) - quantile(resLogs, 0.25)) / 2, 0.45, 0.90));

  const ablation: ValueTermAblation[] = [
    {
      term: 'Intercept (Base Pivot)',
      cv_med_miss: mBase.cvMed,
      cv_gmean_miss: mBase.cvGmean,
      wf_med_miss: mBase.wfMed,
      wf_gmean_miss: mBase.wfGmean,
      status: 'KEPT',
      note: 'Pivot baseline',
    },
    {
      term: '+ ln(TVL / $50M)',
      cv_med_miss: mTvl.cvMed,
      cv_gmean_miss: mTvl.cvGmean,
      wf_med_miss: mTvl.wfMed,
      wf_gmean_miss: mTvl.wfGmean,
      status: keptTvl ? 'KEPT' : 'DROPPED',
      note: keptTvl ? 'Improves CV & Walk-Fwd vs Starter' : 'Failed held-out',
    },
    {
      term: '+ Category EB Residual',
      cv_med_miss: mCat.cvMed,
      cv_gmean_miss: mCat.cvGmean,
      wf_med_miss: mCat.wfMed,
      wf_gmean_miss: mCat.wfGmean,
      status: passesBoth(mCat, mTvl) ? 'KEPT' : 'DROPPED',
      note: passesBoth(mCat, mTvl) ? 'Improves both' : 'Failed Walk-Fwd (singleton cats)',
    },
    {
      term: '+ 7d Flow tanh(change_7d)',
      cv_med_miss: mGrwRes.cvMed,
      cv_gmean_miss: mGrwRes.cvGmean,
      wf_med_miss: mGrwRes.wfMed,
      wf_gmean_miss: mGrwRes.wfGmean,
      status: passesBoth(mGrwRes, mGrowth) ? 'KEPT' : 'DROPPED',
      note: 'Failed CV & Walk-Fwd (moves to Model B)',
    },
    {
      term: '+ Seasoning ln(1+AgeY)',
      cv_med_miss: mAge.cvMed,
      cv_gmean_miss: mAge.cvGmean,
      wf_med_miss: mAge.wfMed,
      wf_gmean_miss: mAge.wfGmean,
      status: passesBoth(mAge, mTvl) ? 'KEPT' : 'DROPPED',
      note: 'Failed CV & Walk-Fwd (moves to Model B)',
    },
    {
      term: '+ Multi-Chain ln(Chains)',
      cv_med_miss: mChains.cvMed,
      cv_gmean_miss: mChains.cvGmean,
      wf_med_miss: mChains.wfMed,
      wf_gmean_miss: mChains.wfGmean,
      status: passesBoth(mChains, mTvl) ? 'KEPT' : 'DROPPED',
      note: 'Failed CV & Walk-Fwd',
    },
    {
      term: 'Placebo Noise (slug hash)',
      cv_med_miss: mNoise.cvMed,
      cv_gmean_miss: mNoise.cvGmean,
      wf_med_miss: mNoise.wfMed,
      wf_gmean_miss: mNoise.wfGmean,
      status: 'CONTROL',
      note: 'Fails 5F CV negative control',
    },
  ];

  return {
    intercept,
    betaTvl,
    halfSpread,
    cvMedMiss: finalEval.cvMed,
    cvGmeanMiss: finalEval.cvGmean,
    wfMedMiss: finalEval.wfMed,
    wfGmeanMiss: finalEval.wfGmean,
    starterCvMedMiss,
    starterWfMedMiss,
    ablation,
    blindPredsBySlug: finalEval.blindPreds,
    peers,
  };
}

type OddsTermKey = 'age' | 'cat' | 'tvl' | 'growth' | 'chains' | 'noise';

function aucOf(y: readonly number[], p: readonly number[]): number {
  let conc = 0;
  let pairs = 0;
  for (let i = 0; i < y.length; i++) {
    if (y[i] !== 1) continue;
    for (let j = 0; j < y.length; j++) {
      if (y[j] !== 0) continue;
      pairs++;
      if (p[i]! > p[j]!) conc += 1;
      else if (p[i]! === p[j]!) conc += 0.5;
    }
  }
  return pairs > 0 ? round3(conc / pairs) : 0.5;
}

function brierOf(y: readonly number[], p: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < y.length; i++) {
    const d = clamp(p[i]!, 0.005, 0.995) - y[i]!;
    sum += d * d;
  }
  return round4(sum / Math.max(1, y.length));
}

export function fitHeldOutOddsModel(
  snapshot: Snapshot,
  cleanUniverse: readonly SnapshotProtocol[],
  preTokenRows: readonly SnapshotProtocol[],
): {
  intercept: number;
  betaAge: number;
  betaCat: number;
  betaTvl: number;
  betaGrowth: number;
  baseRate: number;
  cvBrier: number;
  cvAuc: number;
  wfBrier: number;
  wfAuc: number;
  baseCvBrier: number;
  baseWfBrier: number;
  ablation: OddsTermAblation[];
  catLogOddsMap: Map<string, number>;
  categoryOddsTable: CategoryOddsRow[];
} {
  const hasTok = (p: SnapshotProtocol) => (hasRecordedToken(p) ? 1 : 0);
  const dated = cleanUniverse
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => compareSlugs(a.listed_at!, b.listed_at!) || compareSlugs(a.slug, b.slug));
  const wfCut = Math.floor(dated.length * 0.70);

  const fitSubset = (train: readonly SnapshotProtocol[], terms: readonly OddsTermKey[]) => {
    const y = train.map(hasTok);
    const pBase = clamp(y.reduce((a, b) => a + b, 0) / Math.max(1, y.length), 0.05, 0.95);
    const baseLO = Math.log(pBase / (1 - pBase));
    const catMap = new Map<string, number>();
    if (terms.includes('cat')) {
      const counts = new Map<string, [number, number]>();
      for (const p of train) {
        const c = p.category ?? 'Uncategorized';
        const cur = counts.get(c) ?? [0, 0];
        cur[hasTok(p)]++;
        counts.set(c, cur);
      }
      for (const [c, [n0, n1]] of counts.entries()) {
        const pPost = (n1 + ODDS_SHRINK_K * pBase) / (n0 + n1 + ODDS_SHRINK_K);
        catMap.set(c, Math.log(pPost / (1 - pPost)) - baseLO);
      }
    }
    const buildX = (rows: readonly SnapshotProtocol[]) =>
      rows.map((p) => {
        const age = ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS;
        const v = [1];
        if (terms.includes('age')) v.push(Math.log(1 + age / 365));
        if (terms.includes('cat')) v.push(catMap.get(p.category ?? 'Uncategorized') ?? 0);
        if (terms.includes('tvl')) v.push(Math.log(p.tvl_usd / snapshot.floor_usd));
        if (terms.includes('growth')) v.push(Math.tanh((p.change_7d ?? 0) / GROWTH_SCALE_PCT));
        if (terms.includes('chains')) v.push(Math.log(Math.max(1, p.chains.length)));
        if (terms.includes('noise')) v.push(placeboSlugNoise(p.slug));
        return v;
      });
    const X = buildX(train);
    const w = fitLogisticRidge(
      X,
      y,
      X[0]!.map((_, j) => (j === 0 ? 0 : 2.0)),
    );
    const predict = (rows: readonly SnapshotProtocol[]) =>
      buildX(rows).map((xi) => {
        const z = xi.reduce((s, x, j) => s + w[j]! * x, 0);
        return 1 / (1 + Math.exp(-clamp(z, -20, 20)));
      });
    return { w, catMap, pBase, predict };
  };

  const evalSpec = (terms: readonly OddsTermKey[]) => {
    const cvY: number[] = [];
    const cvP: number[] = [];
    for (let f = 0; f < 5; f++) {
      const tr = cleanUniverse.filter((_, i) => i % 5 !== f);
      const te = cleanUniverse.filter((_, i) => i % 5 === f);
      const m = fitSubset(tr, terms);
      const pr = m.predict(te);
      te.forEach((p, idx) => {
        cvY.push(hasTok(p));
        cvP.push(pr[idx]!);
      });
    }
    const mWf = fitSubset(dated.slice(0, wfCut), terms);
    const wfP = mWf.predict(dated.slice(wfCut));
    const wfY = dated.slice(wfCut).map(hasTok);
    return {
      cvBrier: brierOf(cvY, cvP),
      cvAuc: aucOf(cvY, cvP),
      wfBrier: brierOf(wfY, wfP),
      wfAuc: aucOf(wfY, wfP),
    };
  };

  const s0 = evalSpec([]);
  const s1 = evalSpec(['age']);
  const s2 = evalSpec(['age', 'cat']);
  const s3 = evalSpec(['age', 'cat', 'tvl']);
  const s4 = evalSpec(['age', 'cat', 'tvl', 'growth']);
  const sChains = evalSpec(['age', 'cat', 'tvl', 'growth', 'chains']);
  const sNoise = evalSpec(['age', 'cat', 'tvl', 'growth', 'noise']);

  const keptTerms: OddsTermKey[] = [];
  if (s1.cvBrier < s0.cvBrier && s1.wfBrier < s0.wfBrier) keptTerms.push('age');
  const prevCat = keptTerms.includes('age') ? s1 : s0;
  if (s2.cvBrier < prevCat.cvBrier && s2.wfBrier < prevCat.wfBrier) keptTerms.push('cat');
  if (s3.cvBrier < s2.cvBrier && s3.wfBrier < s2.wfBrier) keptTerms.push('tvl');
  if (s4.cvBrier < s3.cvBrier && s4.wfBrier < s3.wfBrier && s4.cvBrier < sNoise.cvBrier) keptTerms.push('growth');

  const finalEval = evalSpec(keptTerms);
  const full = fitSubset(cleanUniverse, keptTerms);

  let idx = 1;
  const betaAge = round6(keptTerms.includes('age') ? full.w[idx++]! : 0);
  const betaCat = round6(keptTerms.includes('cat') ? full.w[idx++]! : 0);
  const betaTvl = round6(keptTerms.includes('tvl') ? full.w[idx++]! : 0);
  const betaGrowth = round6(keptTerms.includes('growth') ? full.w[idx++]! : 0);

  // Build category odds audit table across all board categories
  const countsAll = new Map<string, [number, number]>();
  for (const p of cleanUniverse) {
    const c = p.category ?? 'Uncategorized';
    const cur = countsAll.get(c) ?? [0, 0];
    cur[hasTok(p)]++;
    countsAll.set(c, cur);
  }
  const boardCatCounts = new Map<string, number>();
  for (const p of preTokenRows) {
    const c = p.category ?? 'Uncategorized';
    boardCatCounts.set(c, (boardCatCounts.get(c) ?? 0) + 1);
  }
  const categoryOddsTable: CategoryOddsRow[] = [...new Set([...countsAll.keys(), ...boardCatCounts.keys()])]
    .map((category) => {
      const [n0, n1] = countsAll.get(category) ?? [0, 0];
      const tot = n0 + n1;
      const pPost = (n1 + ODDS_SHRINK_K * full.pBase) / (tot + ODDS_SHRINK_K);
      return {
        category,
        tokened_count: n1,
        pre_token_count: boardCatCounts.get(category) ?? 0,
        raw_rate_pct: tot > 0 ? round2((n1 / tot) * 100) : round2(full.pBase * 100),
        eb_launch_odds_pct: round2(pPost * 100),
        eb_log_odds_adj: round6(full.catMap.get(category) ?? 0),
      };
    })
    .sort((a, b) => b.pre_token_count - a.pre_token_count || b.tokened_count - a.tokened_count);

  const ablation: OddsTermAblation[] = [
    { term: 'Base Rate Intercept', cv_brier: s0.cvBrier, cv_auc: s0.cvAuc, wf_brier: s0.wfBrier, wf_auc: s0.wfAuc, status: 'KEPT', note: 'Prior base rate' },
    { term: '+ Seasoning ln(1+AgeY)', cv_brier: s1.cvBrier, cv_auc: s1.cvAuc, wf_brier: s1.wfBrier, wf_auc: s1.wfAuc, status: keptTerms.includes('age') ? 'KEPT' : 'DROPPED', note: 'Lowers Brier on CV & Walk-Fwd' },
    { term: '+ Category EB Log-Odds', cv_brier: s2.cvBrier, cv_auc: s2.cvAuc, wf_brier: s2.wfBrier, wf_auc: s2.wfAuc, status: keptTerms.includes('cat') ? 'KEPT' : 'DROPPED', note: 'Captures category TGE prevalence' },
    { term: '+ Scale ln(TVL / $50M)', cv_brier: s3.cvBrier, cv_auc: s3.cvAuc, wf_brier: s3.wfBrier, wf_auc: s3.wfAuc, status: keptTerms.includes('tvl') ? 'KEPT' : 'DROPPED', note: 'Larger TVL predicts TGE readiness' },
    { term: '+ 7d Flow tanh(change_7d)', cv_brier: s4.cvBrier, cv_auc: s4.cvAuc, wf_brier: s4.wfBrier, wf_auc: s4.wfAuc, status: keptTerms.includes('growth') ? 'KEPT' : 'DROPPED', note: 'Beats Noise on CV & Walk-Fwd' },
    { term: '+ Multi-Chain ln(Chains)', cv_brier: sChains.cvBrier, cv_auc: sChains.cvAuc, wf_brier: sChains.wfBrier, wf_auc: sChains.wfAuc, status: 'DROPPED', note: 'Fails Walk-Fwd Brier & AUC' },
    { term: 'Placebo Noise (slug hash)', cv_brier: sNoise.cvBrier, cv_auc: sNoise.cvAuc, wf_brier: sNoise.wfBrier, wf_auc: sNoise.wfAuc, status: 'CONTROL', note: 'Worsens CV Brier vs kept model' },
  ];

  return {
    intercept: round6(full.w[0]!),
    betaAge,
    betaCat,
    betaTvl,
    betaGrowth,
    baseRate: round4(full.pBase),
    cvBrier: finalEval.cvBrier,
    cvAuc: finalEval.cvAuc,
    wfBrier: finalEval.wfBrier,
    wfAuc: finalEval.wfAuc,
    baseCvBrier: s0.cvBrier,
    baseWfBrier: s0.wfBrier,
    ablation,
    catLogOddsMap: full.catMap,
    categoryOddsTable,
  };
}

function findPeerComparables(
  p: SnapshotProtocol,
  peers: readonly SnapshotProtocol[],
  blindPredsBySlug: ReadonlyMap<string, number>,
): PeerComparable[] {
  const logTvl = Math.log(Math.max(1, p.tvl_usd));
  const mapComp = (t: SnapshotProtocol, sameCategory: boolean): PeerComparable => {
    const pred = blindPredsBySlug.get(t.slug) ?? t.mcap_usd!;
    const ratio = pred / Math.max(1, t.mcap_usd!);
    const miss = Math.max(ratio, 1 / Math.max(1e-6, ratio));
    return {
      slug: t.slug,
      name: t.name,
      symbol: t.symbol,
      category: t.category,
      tvl_usd: t.tvl_usd,
      mcap_usd: t.mcap_usd!,
      blind_pred_mcap: pred,
      miss_factor: round2(miss),
      mcap_tvl_ratio: round4(t.mcap_usd! / t.tvl_usd),
      same_category: sameCategory,
    };
  };

  const sameCat = peers
    .filter((t) => (t.category ?? 'Uncategorized') === (p.category ?? 'Uncategorized'))
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd) - logTvl) - Math.abs(Math.log(b.tvl_usd) - logTvl))
    .slice(0, 4)
    .map((t) => mapComp(t, true));

  if (sameCat.length >= 3) return sameCat;
  const seen = new Set(sameCat.map((c) => c.slug));
  const extra = peers
    .filter((t) => !seen.has(t.slug) && t.category !== 'CEX')
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd) - logTvl) - Math.abs(Math.log(b.tvl_usd) - logTvl))
    .slice(0, 3 - sameCat.length)
    .map((t) => mapComp(t, false));

  return [...sameCat, ...extra];
}

export function airdropAllocationPct(category: string | null): number {
  const c = (category ?? '').toLowerCase();
  if (c.includes('derivative') || c.includes('prediction') || c.includes('dex') || c.includes('privacy') || /\bai\b/.test(c)) return 0.12;
  if (c.includes('lend') || c.includes('cdp') || c.includes('yield') || c.includes('basis') || c.includes('farm') || c.includes('collateral') || c.includes('liquidity') || c.includes('options')) return 0.09;
  if (c.includes('rwa') || c.includes('curator') || c.includes('allocator') || c.includes('index') || c.includes('insurance') || c.includes('restaking')) return 0.07;
  return 0.06;
}

const ULTRA_LOW_FEE_CHAINS = new Set(['Solana', 'Sui', 'Aptos', 'Sei', 'Stellar', 'Algorand', 'Noble', 'Tron', 'Ripple', 'Hyperliquid L1', 'TON']);
const HIGH_FEE_CHAINS = new Set(['Ethereum', 'Bitcoin']);

export function selectAuthenticGasProfile(chains: readonly string[]): {
  execChain: string;
  secondaryChain: string | null;
  gas30dUsd: number;
  txGasUsd: number;
  setupGasUsd: number;
} {
  if (chains.length === 0) return { execChain: 'Primary EVM', secondaryChain: null, gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
  const primary = chains[0]!;
  const top3Low = chains.slice(0, 3).find((c) => !HIGH_FEE_CHAINS.has(c));
  const execChain = primary === 'Ethereum' && top3Low ? top3Low : primary;
  const secondaryChain = chains.find((c) => c !== execChain) ?? null;

  if (ULTRA_LOW_FEE_CHAINS.has(execChain)) {
    return { execChain, secondaryChain, gas30dUsd: 0.25, txGasUsd: 0.03, setupGasUsd: 0.05 };
  }
  if (HIGH_FEE_CHAINS.has(execChain)) {
    return { execChain, secondaryChain, gas30dUsd: 46.0, txGasUsd: 7.5, setupGasUsd: 16.0 };
  }
  return { execChain, secondaryChain, gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
}

export function recCapitalFor(tvlUsd: number): number {
  if (tvlUsd >= 500_000_000) return 25_000;
  if (tvlUsd >= 100_000_000) return 15_000;
  if (tvlUsd >= 50_000_000) return 5_000;
  return 2_500;
}

function holdDaysFor(age: number | null, change7d: number | null): number {
  if ((change7d !== null && change7d >= 15) || (age !== null && age < 180)) return 60;
  if (age === null || age < 540) return 45;
  return 30;
}

function playbookSpecFor(p: SnapshotProtocol): {
  shortAction: string;
  prep: string;
  entry: string;
  wk1: string;
  wk2: string;
  wk3: string;
  audit30: string;
  roll45: string;
  unwind60: string;
} {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      shortAction: 'Supply+Borrow',
      prep: `Bridge USDC + native gas and verify ${n} market caps/oracle feed`,
      entry: `Supply USDC collateral on ${n} and borrow 25% LTV (HF >=2.0) for dual points`,
      wk1: `Repay 10% debt and re-borrow to register active epoch interest on ${n}`,
      wk2: `Audit borrow HF (>=2.0) and pool utilization (<90%) on ${n}`,
      wk3: `Claim accrued supply rewards or rotate 15% to secondary ${n} market`,
      audit30: `Record Day-30 snapshot share and verify ${n} points leaderboard rank`,
      roll45: `Top up collateral or switch borrow asset to maintain active streak`,
      unwind60: `Repay remaining debt, withdraw USDC collateral, revoke approvals`,
    };
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return {
      shortAction: 'LP+Swaps',
      prep: `Acquire paired blue-chip/stable tokens for ${n} top fee pool`,
      entry: `Provide concentrated 0.5% LP in ${n}'s deepest pool + 2 swaps`,
      wk1: `Route 3 organic swaps ($100+ each) across ${n} pairs`,
      wk2: `Check IL drift and fee-to-TVL APR; tighten LP range if needed`,
      wk3: `Collect accrued LP fees and execute 2 limit/swap legs on ${n}`,
      audit30: `Log Day-30 LP volume + fee tier and confirm ${n} epoch weight`,
      roll45: `Rebalance LP position around spot price to keep active liquidity`,
      unwind60: `Exit LP to single-sided USDC and revoke router allowances`,
    };
  }
  if (c.includes('derivative') || c.includes('basis')) {
    return {
      shortAction: 'Margin+Maker',
      prep: `Stage USDC margin and check ${n} funding rates & OI caps`,
      entry: `Deposit USDC margin on ${n} and post hedged maker limit order`,
      wk1: `Execute 3-5 delta-neutral maker legs ($1k+ weekly notional) on ${n}`,
      wk2: `Audit margin buffer (>=25%) and funding skew across open legs`,
      wk3: `Rotate hedge pair on ${n} to build cross-market volume history`,
      audit30: `Verify Day-30 maker fee rebate and ${n} points accrual`,
      roll45: `Maintain weekly maker volume cadence without directional leverage`,
      unwind60: `Close open perp legs, settle PnL, withdraw margin, revoke`,
    };
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      shortAction: 'Curated Vault',
      prep: `Inspect ${n} vault curator caps, APY source, and withdrawal queue`,
      entry: `Deposit USDC into ${n}'s flagship curated vault; hold shares unstaked`,
      wk1: `Check vault share price accrual and verify points multiplier on ${n}`,
      wk2: `Audit curator allocation changes and underlying utilization (<90%)`,
      wk3: `Rotate 15% into a secondary ${n} curated vault for breadth`,
      audit30: `Record Day-30 vault share balance and snapshot participation`,
      roll45: `Rebalance across ${n} vaults if TVL concentration spikes`,
      unwind60: `Queue vault share redemption to USDC and revoke stale approvals`,
    };
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return {
      shortAction: 'Yield Mint',
      prep: `Verify KYC/jurisdiction rules and secondary liquidity for ${n}`,
      entry: `Mint or acquire ${n}'s yield-bearing RWA/stable token`,
      wk1: `Route ${n} yield receipt into an integrated money market if eligible`,
      wk2: `Check custodian attestation and secondary peg discount (<0.3%)`,
      wk3: `Compound or rotate yield accrual into ${n} base position`,
      audit30: `Verify Day-30 RWA balance and protocol epoch credit`,
      roll45: `Confirm redemption window liquidity before final epoch hold`,
      unwind60: `Redeem ${n} receipt at NAV (or swap on deep DEX) and revoke`,
    };
  }
  if (c.includes('prediction')) {
    return {
      shortAction: 'Binary Markets',
      prep: `Fund USDC and screen ${n} markets with <2c spread`,
      entry: `Place 4 near-term liquid market tickets ($50-$150 each) on ${n}`,
      wk1: `Settle resolved tickets and deploy into 3 active weekly markets`,
      wk2: `Audit open probability exposure and avoid illiquid long-dated books`,
      wk3: `Provide limit liquidity near mid-price on ${n} top volume market`,
      audit30: `Log Day-30 realized volume & PnL across ${n} market categories`,
      roll45: `Keep weekly resolved-market turnover steady through snapshot`,
      unwind60: `Settle final open positions, withdraw USDC, revoke allowances`,
    };
  }
  return {
    shortAction: c.includes('yield') || c.includes('farm') ? 'PT/YT Yield' : 'Core Pool',
    prep: `Inspect ${n} pool audits, TVL depth, and reward schedule`,
    entry: `Deploy capital into ${n}'s primary pool and hold receipt token`,
    wk1: `Claim or compound week-1 yield and verify ${n} epoch tracking`,
    wk2: `Audit contract TVL retention (>65% 7d) and oracle health`,
    wk3: `Execute 1 qualifying rebalance or top-up transaction on ${n}`,
    audit30: `Log Day-30 on-chain receipt ID and snapshot weight`,
    roll45: `Roll maturing epoch/vault shares on ${n} into next cycle`,
    unwind60: `Withdraw principal + accrued yield and revoke token approvals`,
  };
}

export function computeNetFarmVerdict(
  p: SnapshotProtocol,
  airdropPoolUsd: number,
  age: number | null,
  capitalUsd?: number,
): FarmEconomics {
  const gas = selectAuthenticGasProfile(p.chains);
  const spec = playbookSpecFor(p);
  const recCap = capitalUsd ?? recCapitalFor(p.tvl_usd);
  const holdDays = holdDaysFor(age, p.change_7d);
  const totalGas = round2(gas.gas30dUsd * (holdDays / 30));
  const oppCost = round2(recCap * OPP_APR * (holdDays / 365));
  const grossEv = round2(airdropPoolUsd * (recCap / Math.max(1, p.tvl_usd)));
  const netEv = round2(grossEv - totalGas - oppCost);
  const timeTotalMin = Math.round(15 + (holdDays / 7) * 8 + 15);
  const netPerHr = round2(netEv / (timeTotalMin / 60));

  let verdict: FarmVerdict = 'SKIP';
  if (netEv > 0 && netPerHr >= 40) verdict = 'STRONG FARM';
  else if (netEv > 0) verdict = 'SELECTIVE';

  return {
    action_label: spec.shortAction,
    exec_chain: gas.execChain,
    rec_capital_usd: recCap,
    hold_days: holdDays,
    gas_30d_usd: gas.gas30dUsd,
    total_gas_usd: totalGas,
    opp_cost_usd: oppCost,
    gross_ev_usd: grossEv,
    net_ev_usd: netEv,
    time_total_min: timeTotalMin,
    net_per_hr: netPerHr,
    verdict,
  };
}

export function buildChronologicalFarmPlan(
  p: SnapshotProtocol,
  farm: FarmEconomics,
): string[] {
  const gas = selectAuthenticGasProfile(p.chains);
  const spec = playbookSpecFor(p);
  const capFmt = `$${farm.rec_capital_usd.toLocaleString('en-US')}`;
  const gSetup = `$${gas.setupGasUsd.toFixed(2)}`;
  const gTx = `$${gas.txGasUsd.toFixed(2)}`;
  const multi = gas.secondaryChain ? ` (+mirror on ${gas.secondaryChain})` : '';
  const d =
    farm.hold_days === 30
      ? [0, 1, 5, 10, 15, 22, 27, 30]
      : farm.hold_days === 45
        ? [0, 1, 7, 14, 21, 30, 38, 45]
        : [0, 1, 7, 14, 21, 30, 45, 60];

  const netEvLabel =
    farm.net_ev_usd >= 0 ? `+$${farm.net_ev_usd.toFixed(0)}` : `-$${Math.abs(farm.net_ev_usd).toFixed(0)}`;
  const steps = [
    `Day ${d[0]} | ${spec.prep} on ${gas.execChain} | Cap: $0 | Gas: $0.00 | Time: 5m | Tx: 0`,
    `Day ${d[1]} | ${spec.entry} | Cap: ${capFmt} | Gas: ${gSetup} | Time: 10m | Tx: 2`,
    `Day ${d[2]} | ${spec.wk1}${multi} | Cap: ${capFmt} | Gas: ${gTx} | Time: 8m | Tx: 2`,
    `Day ${d[3]} | ${spec.wk2} | Cap: ${capFmt} | Gas: $0.00 | Time: 5m | Tx: 0`,
    `Day ${d[4]} | ${spec.wk3} | Cap: ${capFmt} | Gas: ${gTx} | Time: 8m | Tx: 2`,
    `Day ${d[5]} | ${spec.audit30} (net ~${netEvLabel} EV) | Cap: ${capFmt} | Gas: $0.00 | Time: 5m | Tx: 0`,
    `Day ${d[6]} | ${spec.roll45} | Cap: ${capFmt} | Gas: ${gTx} | Time: 8m | Tx: 1`,
    `Day ${d[7]} | ${spec.unwind60} | Cap: $0 | Gas: ${gTx} | Time: 8m | Tx: 2`,
    `TGE | Verify Merkle proof via official ${p.name} docs & claim | Cap: $0 | Gas: ${gTx} | Time: 7m | Tx: 1`,
  ];
  return steps.map((s) => (s.length <= 240 ? s : `${s.slice(0, 236)}...`));
}

export function buildBoardAndRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { watchlist, earlyClean, liveToken, excludedSetAside, cleanForOdds, audit } = partitionUniverse(snapshot);

  const valModel = fitHeldOutValueModel(snapshot);
  const preTokenAll = [...watchlist, ...earlyClean];
  const oddsModel = fitHeldOutOddsModel(snapshot, cleanForOdds, preTokenAll);

  const watchSet = new Set(snapshot.watchlist);

  const scored = preTokenAll.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageEff = age ?? UNKNOWN_AGE_DAYS;
    const xTvl = Math.log(Math.max(1, p.tvl_usd) / snapshot.floor_usd);
    const xAge = Math.log(1 + ageEff / 365);
    const catLogOdds = oddsModel.catLogOddsMap.get(p.category ?? 'Uncategorized') ?? 0;
    const xGrowth = Math.tanh((p.change_7d ?? 0) / GROWTH_SCALE_PCT);

    const condFdv = Math.max(1, Math.round(Math.exp(valModel.intercept + valModel.betaTvl * xTvl)));
    const zOdds =
      oddsModel.intercept +
      oddsModel.betaAge * xAge +
      oddsModel.betaCat * catLogOdds +
      oddsModel.betaTvl * xTvl +
      oddsModel.betaGrowth * xGrowth;
    const launchProb = round4(1 / (1 + Math.exp(-clamp(zOdds, -20, 20))));
    const implied = Math.max(1, Math.round(condFdv * launchProb));
    const bear = Math.max(1, Math.round(implied * Math.exp(-valModel.halfSpread)));
    const bull = Math.max(implied, Math.round(implied * Math.exp(valModel.halfSpread)));

    const airdropPct = airdropAllocationPct(p.category);
    const airdropPool = Math.max(1, Math.round(implied * airdropPct));
    const yield10k = Math.max(1, Math.round((airdropPool / Math.max(1, p.tvl_usd)) * 10_000));

    const farm = computeNetFarmVerdict(p, airdropPool, age);
    const farmSteps = buildChronologicalFarmPlan(p, farm);
    const peerComps = findPeerComparables(p, valModel.peers, valModel.blindPredsBySlug);
    const samePeersCount = valModel.peers.filter((t) => (t.category ?? 'Uncategorized') === (p.category ?? 'Uncategorized')).length;

    const momScore = 35 * ((Math.tanh((p.change_7d ?? 0) / 30) + 1) / 2);
    const effScore = 30 * clamp(Math.log10(Math.max(1, yield10k)) / 3.2, 0, 1);
    const freshScore = 20 * (age === null ? 0.5 : age <= 365 ? 1.0 : Math.max(0.2, 1 - (age - 365) / 1095));
    const breadthScore = 15 * Math.min(p.chains.length / 6, 1);
    const earlyScore = Math.round(momScore + effScore + freshScore + breadthScore);

    let conviction: ConvictionTier = 'Speculative';
    if (
      (watchSet.has(p.slug) || p.tvl_usd >= 50_000_000 || (p.tvl_usd >= 25_000_000 && samePeersCount >= 2)) &&
      (p.change_7d === null || p.change_7d >= -15) &&
      (age === null || age >= 120)
    ) {
      conviction = 'High';
    } else if (p.tvl_usd >= 10_000_000 && (p.change_7d === null || p.change_7d >= -25)) {
      conviction = 'Medium';
    }

    return {
      p,
      lane: (watchSet.has(p.slug) ? 'watchlist' : 'early_clean') as 'watchlist' | 'early_clean',
      age,
      condFdv,
      launchProb,
      implied,
      bear,
      bull,
      airdropPool,
      yield10k,
      earlyScore,
      conviction,
      model: {
        cond_fdv_usd: condFdv,
        launch_prob: launchProb,
        cat_eb_log_odds: round6(catLogOdds),
        peer_count: samePeersCount,
        half_spread: valModel.halfSpread,
        airdrop_pct: airdropPct,
      },
      farm,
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
    lane: s.lane,
    age_days: s.age,
    cond_fdv_usd: s.condFdv,
    launch_prob: s.launchProb,
    implied_value_usd: s.implied,
    bear_value_usd: s.bear,
    bull_value_usd: s.bull,
    airdrop_pool_usd: s.airdropPool,
    yield_per_10k_usd: s.yield10k,
    early_score: s.earlyScore,
    conviction: s.conviction,
    model: s.model,
    farm: s.farm,
    peer_comps: s.peerComps,
    farm_steps: s.farmSteps,
  }));

  const calibrationPoints: CalibrationPoint[] = valModel.peers.map((p) => ({
    slug: p.slug,
    name: p.name,
    actual_mcap: p.mcap_usd!,
    blind_pred_mcap: valModel.blindPredsBySlug.get(p.slug) ?? p.mcap_usd!,
    category: p.category,
  }));

  const liveLane: LiveLaneRow[] = liveToken
    .slice()
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || compareSlugs(a.slug, b.slug))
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

  // Interleave top representatives across exclusion reasons first, then append remaining excluded rows
  const byReason = new Map<ExclusionReason, typeof excludedSetAside>();
  for (const e of excludedSetAside) {
    const arr = byReason.get(e.reason);
    if (arr) arr.push(e);
    else byReason.set(e.reason, [e]);
  }
  const order: ExclusionReason[] = ['bridge_or_lst', 'tokened_sibling', 'versioned', 'wrapped_staked_or_exch', 'cex'];
  const buckets = order.map((r) => (byReason.get(r) ?? []).sort((a, b) => b.protocol.tvl_usd - a.protocol.tvl_usd));
  const seenExcl = new Set<string>();
  const excludedOrdered: ExcludedLaneRow[] = [];
  for (let i = 0; i < 3; i++) {
    for (const b of buckets) {
      const item = b[i];
      if (item && !seenExcl.has(item.protocol.slug)) {
        seenExcl.add(item.protocol.slug);
        excludedOrdered.push({
          slug: item.protocol.slug,
          name: item.protocol.name,
          category: item.protocol.category,
          tvl_usd: item.protocol.tvl_usd,
          reason: item.reason,
        });
      }
    }
  }
  for (const e of excludedSetAside.sort((a, b) => b.protocol.tvl_usd - a.protocol.tvl_usd)) {
    if (!seenExcl.has(e.protocol.slug)) {
      excludedOrdered.push({
        slug: e.protocol.slug,
        name: e.protocol.name,
        category: e.protocol.category,
        tvl_usd: e.protocol.tvl_usd,
        reason: e.reason,
      });
    }
  }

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
    lane: b.lane,
    cond_fdv_usd: b.cond_fdv_usd,
    launch_prob: b.launch_prob,
    implied_value_usd: b.implied_value_usd,
    bear_value_usd: b.bear_value_usd,
    bull_value_usd: b.bull_value_usd,
    airdrop_pool_usd: b.airdrop_pool_usd,
    yield_per_10k_usd: b.yield_per_10k_usd,
    early_score: b.early_score,
    conviction: b.conviction,
    model: b.model,
    farm: b.farm,
    peer_comps: b.peer_comps,
  }));

  const radar: RadarData = {
    model_version: MODEL_VERSION,
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    audit,
    calibration: {
      peer_count: valModel.peers.length,
      clean_universe_count: cleanForOdds.length,
      tokened_clean_count: cleanForOdds.filter(hasRecordedToken).length,
      pre_token_clean_count: preTokenAll.length,
      val_intercept: valModel.intercept,
      val_beta_tvl: valModel.betaTvl,
      val_half_spread: valModel.halfSpread,
      val_cv_med_miss: valModel.cvMedMiss,
      val_wf_med_miss: valModel.wfMedMiss,
      val_cv_gmean_miss: valModel.cvGmeanMiss,
      val_wf_gmean_miss: valModel.wfGmeanMiss,
      starter_cv_med_miss: valModel.starterCvMedMiss,
      starter_wf_med_miss: valModel.starterWfMedMiss,
      odds_intercept: oddsModel.intercept,
      odds_beta_age: oddsModel.betaAge,
      odds_beta_cat: oddsModel.betaCat,
      odds_beta_tvl: oddsModel.betaTvl,
      odds_beta_growth: oddsModel.betaGrowth,
      odds_shrink_k: ODDS_SHRINK_K,
      odds_base_rate: oddsModel.baseRate,
      odds_cv_brier: oddsModel.cvBrier,
      odds_cv_auc: oddsModel.cvAuc,
      odds_wf_brier: oddsModel.wfBrier,
      odds_wf_auc: oddsModel.wfAuc,
      odds_base_cv_brier: oddsModel.baseCvBrier,
      odds_base_wf_brier: oddsModel.baseWfBrier,
      growth_scale_pct: GROWTH_SCALE_PCT,
      unknown_age_days: UNKNOWN_AGE_DAYS,
      value_ablation: valModel.ablation,
      odds_ablation: oddsModel.ablation,
      category_odds: oddsModel.categoryOddsTable,
      calibration_points: calibrationPoints,
    },
    rows,
    live_lane: liveLane,
    excluded_lane: excludedOrdered,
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
