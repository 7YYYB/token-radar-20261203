/**
 * Node 22 TypeScript wrapper around dashboard/engine.js (Single Source of Truth)
 * plus CLI snapshot parser and gate validator.
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../dashboard/engine.js') as Record<string, any>;

export const {
  MODEL_VERSION,
  classifySnapshotProtocols,
  aggregatePeerTvlBySymbol,
  fitDoubleHeldOutValueModel,
  fitDoubleHeldOutOddsModel,
  selectAuthenticGasProfile,
  computeNetFarmVerdict,
  buildChronologicalFarmPlan,
  recomputeRow,
  runIntegrityAudit,
  buildBoardAndRadar,
} = engine;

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

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export function parseSnapshot(rawText: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SnapshotError('snapshot.json must be an object');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.as_of)) {
    throw new SnapshotError('snapshot.json is missing YYYY-MM-DD as_of');
  }
  if (typeof obj.source !== 'string') throw new SnapshotError('snapshot.json is missing source');
  if (typeof obj.floor_usd !== 'number' || !Number.isSafeInteger(obj.floor_usd) || obj.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has invalid floor_usd');
  }
  if (!Array.isArray(obj.protocols) || !Array.isArray(obj.watchlist)) {
    throw new SnapshotError('snapshot.json is missing protocols or watchlist');
  }
  const protocols: SnapshotProtocol[] = obj.protocols.map((item, idx) => {
    const p = item as Record<string, unknown>;
    if (!p || typeof p.slug !== 'string' || typeof p.name !== 'string' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`protocol[${idx}] lacks slug, name, or finite tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd as number,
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

export function validateBoard(board: readonly Record<string, any>[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board row count ${board.length} must be in 100..4000`;
  const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (!snapSlugs.has(row.slug)) return `unknown slug ${row.slug}`;
    if (seen.has(row.slug)) return `duplicate slug ${row.slug}`;
    seen.add(row.slug);
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `invalid implied_value_usd for ${row.slug}`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `invalid farm_steps count for ${row.slug}`;
    }
    for (const step of row.farm_steps) {
      const len = String(step).trim().length;
      if (len < 20 || len > 600) return `farm step length ${len} out of range on ${row.slug}`;
    }
    if (row.rank !== i + 1) return `expected rank ${i + 1}, got ${row.rank}`;
    if (i > 0 && row.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `rank ${i + 1} implied value exceeds rank ${i}`;
    }
  }
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `missing watchlist slug ${w}`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share identical implied_value_usd';
  }
  return null;
}

export function serializeRadarScript(radar: unknown): string {
  return `window.RADAR_DATA=${JSON.stringify(radar)};\n`;
}
