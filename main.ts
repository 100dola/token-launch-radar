import { parseSnapshot, buildRadar, boardIssue, dataScript } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = join(__filename, "..");

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `--${name}=`;
  for (const arg of process.argv) {
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
  }
  return fallback;
}

function copyDir(src: string, dest: string): string[] {
  if (!existsSync(src)) {
    return [];
  }
  mkdirSync(dest, { recursive: true });
  const copied: string[] = [];
  for (const entry of readdirSync(src)) {
    if (entry.startsWith(".")) continue;
    const srcPath = join(src, entry);
    const destPath = join(dest, entry);
    const st = statSync(srcPath);
    if (st.isFile()) {
      copyFileSync(srcPath, destPath);
      copied.push(entry);
    }
  }
  return copied;
}

const inputArg = getArg("input", "/input");
const snapshotPath = inputArg.endsWith(".json") ? inputArg : join(inputArg, "snapshot.json");

if (!existsSync(snapshotPath)) {
  console.error(`No snapshot at ${snapshotPath}`);
  process.exit(2);
}

const snapshotText = readFileSync(snapshotPath, "utf-8");
const snapshot = parseSnapshot(snapshotText);

const radarResult = buildRadar(snapshot);
const board = radarResult.board;
const radar = radarResult.radar;

const issue = boardIssue(board, snapshot);
if (issue !== null) {
  console.error(issue);
  process.exit(1);
}

const outputDir = getArg("output", process.env.MAKEFUN_OUTPUT_DIR ?? "/output");
mkdirSync(outputDir, { recursive: true });

writeFileSync(join(outputDir, "board.json"), JSON.stringify({ rows: board }) + "\n");
writeFileSync(join(outputDir, "data.js"), dataScript(radar));

const dashboardSrc = join(__dirname, "dashboard");
const dashboardDest = join(outputDir, "dashboard");
copyDir(dashboardSrc, dashboardDest);

const screenshotsSrc = join(__dirname, "screenshots");
const screenshotsDest = join(outputDir, "screenshots");
const copiedScreenshots = copyDir(screenshotsSrc, screenshotsDest);

if (copiedScreenshots.length < 3) {
  console.error(`Expected at least 3 screenshots, got ${copiedScreenshots.length}`);
  process.exit(1);
}

const screenshotPattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;
for (const name of copiedScreenshots) {
  if (!screenshotPattern.test(name)) {
    console.error(`Invalid screenshot name: ${name}`);
    process.exit(1);
  }
}

const dossierBytes = buildDossier(outputDir, {
  text_max_bytes: 65536,
  screenshots: { max: 4, max_bytes: 524288 },
  dashboard: { max_files: 400, max_bytes: 4194304 },
});
writeFileSync(join(outputDir, "dossier.json"), dossierBytes);

console.log(`Snapshot: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live)`);
console.log(`Written: board.json, data.js, dashboard/, screenshots/ (${copiedScreenshots.length} images), dossier.json`);