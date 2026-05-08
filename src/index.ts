/**
 * Raw Composio tools are fetched in the backend — see `back/fetch-raw.ts`.
 *
 * From repo root:
 *   cd back && npm install && npm run fetch-raw
 * Writes `back/data/raw/google_raw.json` and `back/data/raw/github_raw.json`.
 *
 * Then run the graph pipeline (writes `back/output/` and copies edge JSON into `front/src/`):
 *   cd back && npm run start:no-llm
 * Or with LLM: `npm run start` (needs API on localhost:8001 per `back/3-llm.ts`).
 *
 * Experimenting from the repo root with Bun remains possible if you install `@composio/core`
 * here — the Hiring readme’s Bun note refers to calling `composio.tools.getRawComposioTools()`
 * manually; this repo’s scripted path lives under `back/`.
 */
