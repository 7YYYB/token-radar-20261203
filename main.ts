/**
 * Token Launch Radar entrypoint (Node 22+ standard library only).
 *
 * Reads the sealed snapshot from /input/snapshot.json (or --input), scores the
 * clean pre-token universe via lib/model.ts, emits /output/board.json and
 * /output/data.js, stages dashboard/ and screenshots/, and writes /output/dossier.json.
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBoardAndRadar,
  parseSnapshot,
  serializeRadarScript,
  validateBoard,
} from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const DOSSIER_TEXT_CAP = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const VALID_IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function readFlag(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${flag}`);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1]!;
  }
  const inline = process.argv.find((arg) => arg.startsWith(`--${flag}=`));
  return inline === undefined ? fallback : inline.slice(flag.length + 3);
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(`--${flag}`);
}

function resolveInputPath(rawInput: string): string {
  return rawInput.endsWith('.json') ? rawInput : join(rawInput, 'snapshot.json');
}

function stageRegularFiles(srcDir: string, dstDir: string): string[] {
  if (!existsSync(srcDir)) return [];
  mkdirSync(dstDir, { recursive: true });
  const staged: string[] = [];
  const entries = readdirSync(srcDir).sort();
  for (const name of entries) {
    if (name.startsWith('.')) continue;
    const srcPath = join(srcDir, name);
    if (!statSync(srcPath).isFile()) continue;
    copyFileSync(srcPath, join(dstDir, name));
    staged.push(name);
  }
  return staged;
}

function main(): void {
  const inputPath = resolveInputPath(readFlag('input', '/input'));
  if (!existsSync(inputPath)) {
    process.stderr.write(`Error: snapshot not found at ${inputPath}\n`);
    process.exit(2);
  }

  const outputDir = readFlag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
  const previewOnly = hasFlag('preview');

  const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));
  const { board, radar } = buildBoardAndRadar(snapshot);
  const gateIssue = validateBoard(board, snapshot);
  if (gateIssue !== null) {
    process.stderr.write(`Error: board validation failed: ${gateIssue}\n`);
    process.exit(1);
  }

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
  writeFileSync(join(outputDir, 'data.js'), serializeRadarScript(radar));

  const dashFiles = stageRegularFiles(join(ROOT_DIR, 'dashboard'), join(outputDir, 'dashboard'));
  if (dashFiles.length === 0) {
    process.stderr.write('Error: dashboard/ contains no files\n');
    process.exit(1);
  }

  if (previewOnly) {
    process.stdout.write(
      `Preview ready in ${outputDir}: ${board.length} rows (${radar.audit.watchlist_count} watchlist, ${radar.audit.early_clean_count} early clean [${radar.audit.early_below_floor_count} <$50M])\n`,
    );
    return;
  }

  const shots = stageRegularFiles(join(ROOT_DIR, 'screenshots'), join(outputDir, 'screenshots'));
  if (shots.length < 3 || shots.length > SCREENSHOT_CAPS.max) {
    process.stderr.write(
      `Error: screenshots/ must contain 3 to ${SCREENSHOT_CAPS.max} images, found ${shots.length}\n`,
    );
    process.exit(1);
  }
  for (const shot of shots) {
    if (!VALID_IMAGE_NAME.test(shot)) {
      process.stderr.write(`Error: invalid screenshot filename: ${shot}\n`);
      process.exit(1);
    }
  }

  const dossierBytes = buildDossier(outputDir, {
    text_max_bytes: DOSSIER_TEXT_CAP,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);

  process.stdout.write(
    `token-radar: ${radar.audit.total_protocols} protocols -> ${board.length} ranked (${radar.audit.watchlist_count} watchlist, ${radar.audit.early_above_floor_count} large early, ${radar.audit.early_below_floor_count} early <$50M, ${radar.audit.live_token_count} live, ${radar.audit.excluded_set_aside_count} set aside)\n` +
      `token-radar: staged ${dashFiles.length} dashboard files, ${shots.length} screenshots, dossier ${dossierBytes.byteLength} bytes -> ${outputDir}\n`,
  );
}

main();
