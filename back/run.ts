// ============================================================
// run.ts — Single entrypoint for the entire pipeline
//
// Usage:
//   tsx run.ts                     ← deterministic + LLM (hits localhost:8001)
//   tsx run.ts --no-llm            ← deterministic only, skip LLM
//
// Expects (from npm run fetch-raw — Composio API):
//   data/raw/google_raw.json
//   data/raw/github_raw.json
//
// Produces:
//   output/googlesuper_edges.json
//   output/github_edges.json
//
// Copies edge JSON into ../front/src/ for Vite imports.
// ============================================================

import { mkdirSync, existsSync, writeFileSync, copyFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { parse } from "./1-parse.js";
import { buildEdges } from "./2-edges.js";
import { llmPass } from "./3-llm.js";

const DATA_DIR = "./data";
const INT_DIR = "./intermediate";
const OUT_DIR = "./output";
const RAW_GOOGLE = `${DATA_DIR}/raw/google_raw.json`;
const RAW_GITHUB = `${DATA_DIR}/raw/github_raw.json`;

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRONT_SRC = join(__dirname, "..", "front", "src");

async function main() {
  const noLlm = process.argv.includes("--no-llm");

  console.log("═══════════════════════════════════════════════════");
  console.log("  Composio Tool Dependency Graph Pipeline");
  console.log("═══════════════════════════════════════════════════\n");

  if (!existsSync(RAW_GOOGLE) && !existsSync(RAW_GITHUB)) {
    console.error("❌ No raw tool JSON found. Run `npm run fetch-raw` in ./back/ (writes data/raw/*.json)");
    process.exit(1);
  }

  // Stage 1: Parse + indexes
  console.log("── Stage 1: Parse & Index ──────────────────────────\n");
  const parsed = parse(DATA_DIR, INT_DIR);

  // Stage 2: Deterministic edge discovery
  console.log("── Stage 2: Deterministic Edge Discovery ───────────\n");
  const { edges, edgeKeys } = buildEdges(parsed);

  // Stage 3: LLM validation + discovery
  console.log("── Stage 3: LLM Pass ───────────────────────────────\n");
  const finalEdges = await llmPass(edges, edgeKeys, parsed, noLlm);

  // Sort: high first, then by consumer, then producer
  finalEdges.sort((a, b) => {
    const co = { high: 0, medium: 1, low: 2 } as Record<string, number>;
    const ca = co[a.confidence] ?? 2, cb = co[b.confidence] ?? 2;
    if (ca !== cb) return ca - cb;
    if (a.to !== b.to) return a.to.localeCompare(b.to);
    return a.from.localeCompare(b.from);
  });

  // Split by toolkit and write separate files
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

  const googleEdges = finalEdges.filter(e => e.from.startsWith("GOOGLESUPER"));
  const githubEdges = finalEdges.filter(e => e.from.startsWith("GITHUB"));

  const outGoogle = `${OUT_DIR}/googlesuper_edges.json`;
  const outGithub = `${OUT_DIR}/github_edges.json`;
  writeFileSync(outGoogle, JSON.stringify(googleEdges, null, 2));
  writeFileSync(outGithub, JSON.stringify(githubEdges, null, 2));

  mkdirSync(FRONT_SRC, { recursive: true });
  copyFileSync(outGoogle, join(FRONT_SRC, "googlesuper_edges.json"));
  copyFileSync(outGithub, join(FRONT_SRC, "github_edges.json"));
  console.log(`📋 Copied edge files → ${FRONT_SRC}/`);

  // Summary
  const gHigh = googleEdges.filter(e => e.confidence === "high").length;
  const gMed  = googleEdges.filter(e => e.confidence === "medium").length;
  const gLlm  = googleEdges.filter(e => e.reason.startsWith("[LLM]")).length;
  const hHigh = githubEdges.filter(e => e.confidence === "high").length;
  const hMed  = githubEdges.filter(e => e.confidence === "medium").length;
  const hLlm  = githubEdges.filter(e => e.reason.startsWith("[LLM]")).length;

  console.log("═══════════════════════════════════════════════════");
  console.log(`  ✅ output/googlesuper_edges.json — ${googleEdges.length} edges`);
  console.log(`     High: ${gHigh}  Medium: ${gMed}  (LLM: ${gLlm})`);
  console.log(`  ✅ output/github_edges.json — ${githubEdges.length} edges`);
  console.log(`     High: ${hHigh}  Medium: ${hMed}  (LLM: ${hLlm})`);
  console.log("═══════════════════════════════════════════════════\n");
}

main().catch(e => { console.error(e); process.exit(1); });
