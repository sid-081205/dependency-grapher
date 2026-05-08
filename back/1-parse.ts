// ============================================================
// 1-parse.ts — Parse real Composio API tool data
//
// The real API shape has:
//   - inputParameters: full JSON Schema with properties + required
//   - outputParameters: opaque — just {data: $ref, error, successful}
//     We CANNOT see the actual output fields.
//
// So our strategy shifts:
//   - Extract all required input params with their types + descriptions
//   - Parse slugs into verb + entity for clustering
//   - Use tags (createHint, updateHint, etc.) to classify tools
//   - Compute input field frequency (how many tools need "owner", "repo", etc.)
// ============================================================

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import type { RawTool } from "./types.js";

export type ParsedTool = {
  slug: string;
  toolkit: string;
  name: string;
  description: string;
  requiredInputs: { name: string; type: string; description: string }[];
  allInputs: { name: string; type: string; description: string }[];
  tags: string[];
  verb: string;
  entity: string;
  isProducer: boolean; // list/get/search/create/find/export
  isConsumer: boolean; // update/delete/patch/add/remove/send/etc
};

export type ParseResult = {
  tools: Record<string, ParsedTool>;
  inputFrequency: Record<string, number>; // param name → how many tools require it
};

// --- Slug parsing ---
const PRODUCER_VERBS = new Set(["list","get","search","fetch","find","query","lookup","read","export","download","retrieve","batch_get","create","check"]);
const CONSUMER_VERBS = new Set(["update","delete","patch","reply","add","remove","modify","set","send","move","copy","archive","unarchive","star","unstar","trash","untrash","mark","clear","insert","append","batch_delete","batch_modify","batch_update","import","accept","approve","block","cancel","assign","merge","close","lock","unlock","enable","disable","configure","convert","abort","dismiss","request","revoke","transfer"]);
const FILLER = new Set(["a","an","the","for","to","by","of","in","from"]);

function singularize(w: string): string {
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.endsWith("ses") || w.endsWith("xes") || w.endsWith("zes") || w.endsWith("ches") || w.endsWith("shes")) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

function parseSlug(slug: string, toolkitSlug: string): { verb: string; entity: string } {
  const prefix = toolkitSlug === "github" ? "GITHUB_" : "GOOGLESUPER_";
  const rest = slug.slice(prefix.length).toLowerCase();
  const tokens = rest.split("_");
  if (tokens.length < 2) return { verb: tokens[0] || "", entity: "" };

  const two = tokens.slice(0, 2).join("_");
  if (PRODUCER_VERBS.has(two) || CONSUMER_VERBS.has(two)) {
    return { verb: two, entity: singularize(tokens.slice(2).filter(t => !FILLER.has(t)).join("_")) };
  }
  const v = tokens[0]!;
  if (PRODUCER_VERBS.has(v) || CONSUMER_VERBS.has(v)) {
    return { verb: v, entity: singularize(tokens.slice(1).filter(t => !FILLER.has(t)).join("_")) };
  }
  return { verb: v, entity: singularize(tokens.slice(1).filter(t => !FILLER.has(t)).join("_")) };
}

export function parse(dataDir: string, intDir: string): ParseResult {
  if (!existsSync(intDir)) mkdirSync(intDir, { recursive: true });

  const tools: Record<string, ParsedTool> = {};
  const inputFreq: Record<string, number> = {};

  for (const file of ["raw/google_raw.json", "raw/github_raw.json"]) {
    const p = `${dataDir}/${file}`;
    if (!existsSync(p)) { console.warn(`⚠ ${p} not found, skipping`); continue; }
    const raw: RawTool[] = JSON.parse(readFileSync(p, "utf-8"));
    console.log(`📦 ${file}: ${raw.length} tools`);

    for (const t of raw) {
      const tk = t.toolkit?.slug || (file.includes("github") ? "github" : "googlesuper");
      const props = t.inputParameters?.properties || {};
      const reqNames = t.inputParameters?.required || [];
      const reqSet = new Set(reqNames);

      const allInputs = Object.entries(props).map(([name, p]) => ({
        name, type: p.type || "string", description: (p.description || "").slice(0, 200),
      }));
      const requiredInputs = allInputs.filter(i => reqSet.has(i.name));

      const { verb, entity } = parseSlug(t.slug, tk);
      const tags = t.tags || [];

      tools[t.slug] = {
        slug: t.slug, toolkit: tk, name: t.name || t.slug,
        description: (t.description || "").slice(0, 300),
        requiredInputs, allInputs, tags, verb, entity,
        isProducer: PRODUCER_VERBS.has(verb) || tags.includes("readHint") || tags.includes("listHint"),
        isConsumer: CONSUMER_VERBS.has(verb) || tags.includes("updateHint") || tags.includes("deleteHint") || tags.includes("createHint"),
      };

      for (const r of requiredInputs) {
        inputFreq[r.name] = (inputFreq[r.name] || 0) + 1;
      }
    }
  }

  console.log(`📊 Total: ${Object.keys(tools).length} tools`);

  // Show most common required inputs (these are "auth context" / generic)
  const sorted = Object.entries(inputFreq).sort((a, b) => b[1] - a[1]);
  console.log(`\n📈 Most common required inputs:`);
  for (const [name, count] of sorted.slice(0, 15)) {
    console.log(`   ${name}: ${count} tools`);
  }

  const result: ParseResult = { tools, inputFrequency: inputFreq };
  writeFileSync(`${intDir}/parse-result.json`, JSON.stringify(result, null, 2));
  console.log(`\n✅ ${intDir}/parse-result.json\n`);
  return result;
}
