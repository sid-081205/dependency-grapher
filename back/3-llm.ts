// ============================================================
// 3-llm.ts — LLM validation + targeted discovery
//
// Hits local Anthropic-compatible API at http://localhost:8001
// Pass --no-llm to skip.
// ============================================================

import type { Edge } from "./types.js";
import type { ParseResult, ParsedTool } from "./1-parse.js";

const BASE_URL = "http://localhost:8001";
const API_KEY = "anything";
const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1024;
const BATCH_SIZE = 40;
const SLEEP_MS = 300;

const AUTH_CONTEXT = new Set(["owner","repo","username","org","organization","user_id","account_id","sender","recipient"]);
const USER_CONTENT = new Set(["body","message","text","content","title","subject","description","comment","query","q","search","name","emails","labels","assignees","apps","permission"]);
const CONFIG = new Set(["format","limit","page","per_page","sort","order","direction","state","filter","max_results","page_size","page_token","fields","include","since","until","data_type","type"]);

function categorize(name: string, desc: string): "entity_ref" | "user_content" | "auth_context" | "config" {
  if (AUTH_CONTEXT.has(name)) return "auth_context";
  if (desc.toLowerCase().includes("currently logged in") || desc.toLowerCase().includes("authenticated user")) return "auth_context";
  if (USER_CONTENT.has(name)) return "user_content";
  if (CONFIG.has(name)) return "config";
  return "entity_ref";
}

async function callLLM(system: string, user: string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE_URL}/v1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, system, messages: [{ role: "user", content: user }] }),
      });
      if (!res.ok) {
        const err = await res.text();
        console.error(`   API ${res.status}: ${err.slice(0, 200)}`);
        if (res.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
        throw new Error(`API error ${res.status}`);
      }
      const data = await res.json() as { content: { type: string; text?: string }[] };
      return data.content.map(c => c.text || "").join("");
    } catch (e: any) {
      if (attempt < 2) { await sleep(1000 * (attempt + 1)); continue; }
      console.error(`   LLM call failed after 3 attempts: ${e.message}`);
      return "[]";
    }
  }
  return "[]";
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

function extractJSON(text: string): any[] {
  const match = text.match(/\[[\s\S]*?\]/);
  if (!match) return [];
  try { return JSON.parse(match[0]); } catch { return []; }
}

// ============================================================
// JOB 1: Validate medium edges
// ============================================================

async function validateMediumEdges(mediumEdges: Edge[], tools: Record<string, ParsedTool>): Promise<{ kept: Edge[]; dropped: number }> {
  if (mediumEdges.length === 0) return { kept: [], dropped: 0 };
  console.log(`🔬 Validating ${mediumEdges.length} medium edges via LLM...\n`);

  const system = `You are validating tool dependency edges for Composio API tools. For each proposed edge, a "producer" tool's output supposedly provides a value needed by a "consumer" tool's required input.

Determine if this is a genuine dependency. Consider:
- Does the producer tool logically return the kind of data the consumer needs?
- A LIST or GET tool for an entity almost certainly returns that entity's IDs.
- A CREATE tool returns the ID of the created resource.

Respond with ONLY a JSON array of booleans, one per edge. true = valid, false = not valid.`;

  const kept: Edge[] = [];
  let dropped = 0;

  for (let i = 0; i < mediumEdges.length; i += BATCH_SIZE) {
    const batch = mediumEdges.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(mediumEdges.length / BATCH_SIZE);
    console.log(`   Batch ${batchNum}/${totalBatches} (${batch.length} edges)...`);

    const prompt = batch.map((e, idx) => {
      const prod = tools[e.from];
      const cons = tools[e.to];
      const consInput = cons?.requiredInputs.find(r => r.name === e.param);
      return `[${idx}] ${e.from} → ${e.to}
  Producer: "${prod?.name}" (${prod?.verb} ${prod?.entity}) — ${prod?.description?.slice(0, 120)}
  Consumer needs: ${e.param} (${consInput?.type || "?"}): ${consInput?.description?.slice(0, 120) || "no description"}`;
    }).join("\n\n");

    const response = await callLLM(system, prompt);
    const verdicts = extractJSON(response);

    for (let j = 0; j < batch.length; j++) {
      if (verdicts[j] === false) { dropped++; }
      else { kept.push(batch[j]!); }
    }

    if (i + BATCH_SIZE < mediumEdges.length) await sleep(SLEEP_MS);
  }

  console.log(`   ✅ Kept ${kept.length}, dropped ${dropped}\n`);
  return { kept, dropped };
}

// ============================================================
// JOB 2: Discover missing edges
// ============================================================

async function discoverMissing(tools: Record<string, ParsedTool>, edgeKeys: Set<string>, resolvedParams: Set<string>): Promise<Edge[]> {
  const unresolved: { consumer: ParsedTool; param: string; desc: string; type: string }[] = [];
  for (const tool of Object.values(tools)) {
    for (const req of tool.requiredInputs) {
      if (resolvedParams.has(`${tool.slug}:${req.name}`)) continue;
      if (categorize(req.name, req.description) !== "entity_ref") continue;
      unresolved.push({ consumer: tool, param: req.name, desc: req.description, type: req.type });
    }
  }

  if (unresolved.length === 0) { console.log(`🔎 No unresolved entity references.\n`); return []; }
  console.log(`🔎 Searching for ${unresolved.length} unresolved entity refs via LLM...\n`);

  const system = `You are finding tool dependencies for Composio API tools. For each unresolved required input, pick which producer tools (if any) can provide the needed value.

Respond with ONLY a JSON array. Each element: {"idx": <number>, "producers": ["SLUG1", "SLUG2"]} or {"idx": <number>, "producers": []} if none match.`;

  const discovered: Edge[] = [];

  for (let i = 0; i < unresolved.length; i += 20) {
    const batch = unresolved.slice(i, i + 20);
    const batchNum = Math.floor(i / 20) + 1;
    const totalBatches = Math.ceil(unresolved.length / 20);
    console.log(`   Batch ${batchNum}/${totalBatches} (${batch.length} params)...`);

    const prompt = batch.map((u, idx) => {
      const candidates = Object.values(tools)
        .filter(t => t.toolkit === u.consumer.toolkit && t.slug !== u.consumer.slug && t.isProducer)
        .filter(t => {
          const paramTokens = u.param.toLowerCase().split("_").filter(tk => tk.length > 2 && !["the","for"].includes(tk));
          const toolText = (t.name + " " + t.entity + " " + t.verb).toLowerCase();
          return paramTokens.some(tok => toolText.includes(tok));
        })
        .slice(0, 15);

      if (candidates.length === 0) return null;

      const candList = candidates.map(c =>
        `  - ${c.slug} ("${c.name}"): ${c.description?.slice(0, 80)}`
      ).join("\n");

      return `[${idx}] ${u.consumer.slug} requires "${u.param}" (${u.type}): ${u.desc?.slice(0, 120)}
Candidates:
${candList}`;
    }).filter(Boolean).join("\n\n");

    if (!prompt.trim()) continue;

    const response = await callLLM(system, prompt);
    const results = extractJSON(response) as { idx: number; producers: string[] }[];

    for (const r of results) {
      if (!r.producers?.length) continue;
      const u = batch[r.idx];
      if (!u) continue;
      for (const ps of r.producers) {
        if (!tools[ps]) continue;
        if (tools[ps]!.toolkit !== u.consumer.toolkit) continue;
        const k = `${ps}→${u.consumer.slug}:${u.param}`;
        if (edgeKeys.has(k)) continue;
        edgeKeys.add(k);
        discovered.push({
          from: ps, to: u.consumer.slug, param: u.param, confidence: "medium",
          reason: `[LLM] '${u.consumer.slug}' requires '${u.param}' which is an output field of '${ps}'`,
        });
      }
    }
    if (i + 20 < unresolved.length) await sleep(SLEEP_MS);
  }

  console.log(`   ✅ Discovered ${discovered.length} new edges\n`);
  return discovered;
}

export async function llmPass(edges: Edge[], edgeKeys: Set<string>, parsed: ParseResult, skipLlm: boolean): Promise<Edge[]> {
  if (skipLlm) { console.log(`⏭️  --no-llm, skipping LLM pass\n`); return edges; }

  const highEdges = edges.filter(e => e.confidence === "high");
  const mediumEdges = edges.filter(e => e.confidence === "medium");

  const { kept } = await validateMediumEdges(mediumEdges, parsed.tools);

  const resolvedParams = new Set<string>();
  for (const e of [...highEdges, ...kept]) resolvedParams.add(`${e.to}:${e.param}`);

  const discovered = await discoverMissing(parsed.tools, edgeKeys, resolvedParams);

  return [...highEdges, ...kept, ...discovered];
}
