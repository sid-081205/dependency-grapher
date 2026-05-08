live: [dependency-grapher.vercel.app](https://dependency-grapher.vercel.app)

## this repo in short

`fetch-raw` pulls composio’s raw googlesuper + github tools into `back/data/raw/*.json`.

`1-parse.ts` reads that: grabs each tool’s input schema (`required`, types, blurbs), turns the slug into verb + entity, tags likely producers (`list/get/…`) vs consumers (`update/send/…`) using verbs + composio hints, and saves `intermediate/parse-result.json`. composio doesn’t expose real output shapes — only inputs — so everything downstream reasons from “what ids does this caller need?”

`2-edges.ts` links tools **inside each toolkit**: one pass pairs producers and consumers whose **entities line up** and whose required param names look like ids that producer type would emit (aliases + camelCase ids). another pass adds edges when an input description **mentions another tool name**. a third maps param names (`calendar_id`, `thread_id`, …) to **inferred owning entities** and pulls producers there when the first pass would miss (`event` needing `calendar_id`, etc.). it skips repo-wide noise (owner, bodies, paging, filters…).

optional `3-llm.ts` (needs `localhost:8001` - i host my llm there): **batch-checks medium edges** from that third pass (keep vs drop); then hunts **still-unresolved ids** via short producer candidate lists sent to the llm.

`run.ts` strings it together (add `--no-llm` to stop at deterministic edges), splits by `GOOGLESUPER_*` vs `GITHUB_*`, writes `back/output/*.json`, and **copies** those files into `front/src/` so the ui imports them statically.

layers in the frontend are just scale: hundreds of edges on one canvas is unreadable → platform → category → tile grid → sidebar ego graph around one node.

### backend — run it quickly

from repo root, `cd back && npm install`, then either `npm run all:no-llm` (fetch raw json + build edges, no localhost llm) or `npm run fetch-raw` once and later `npm run start:no-llm` / `npm run start` depending on whether you want the llm stage (needs `localhost:8001` per `back/3-llm.ts`). outputs land in `back/output/` and edge json is synced to `front/src/` for the visualizer (`cd ../front && npm run dev`).

---

# build a tool dependency graph (60-120 mins)

we care about the quality and structure of the dependency relationships you discover

some actions need precursor actions before being able to execute them

a concrete example

1. the tool `GMAIL_REPLY_TO_THREAD` which needs a `thread_id`
2. which can be got by `GMAIL_LIST_THREADS` as an example, there could be other ways to get a `thread_id` too

a second more dense exmaple
the send email tool needs an email, if you give a name it should fetch the name from contacts and then you can send the email



when we agentically execute actions inside composio, we need to know either what info to get from the user or what other action we should take before we execute the action.

you are supposed to build a dependency graph for this

to keep this limited in scope, we expect you to only do it for [Google Super](https://docs.composio.dev/toolkits/googlesuper) and [Github](https://docs.composio.dev/toolkits/github)

the final submission should be a visualized dependency graph where i can see connection (this is not super important just should exist for me to see if graph with edges and nodes)

## get started

1. go to https://platform.composio.dev and get an api key
2. run `COMPOSIO_API_KEY=PUT_YOUR_KEY_HERE sh scaffold.sh` will give you an **openrouter-key**
3. **`cd back && npm install`**
4. **`cd back && npm run fetch-raw`** — calls Composio; writes **`back/data/raw/google_raw.json`** and **`github_raw.json`**
5. Run the pipeline from **`back/`** — reads **`data/raw/`**, writes **`output/`**, copies edges to **`front/src/`**:
   - **`npm run start:no-llm`** — deterministic only (no localhost LLM proxy)
   - **`npm run start`** — includes LLM pass (needs API on **`localhost:8001`**, see `back/3-llm.ts`)
   - Shortcut: **`npm run all:no-llm`** (`fetch-raw` + deterministic graph) or **`npm run all`** (fetch + **`start`** with LLM — needs localhost proxy)
6. Open the visualizer from **`front/`** (`npm run dev` — see `front/package.json`). Tool fetch details also noted in **`src/index.ts`** (comments).

you can implement this with whatever language you want, feel free to use language models and coding tools

## submit

once you are done use `sh upload.sh <your_email> [--skip-session]`

## agent session tracing (required by default)

- `upload.sh` collects recent local agent sessions into `agent-sessions/` before creating your submission zip.
- It includes recent activity from this task folder for Codex, Claude Code, OpenCode, and Cursor (90-minute window).
- If no recent sessions are found, interactive runs prompt you before continuing.
- Use `--skip-session` only if you explicitly want to upload without session tracing.

examples:

- `sh upload.sh your_email@example.com`
- `sh upload.sh your_email@example.com --skip-session`

NOTE:  Feel free to use LLM, you will be judged by the quality of output, eval...
