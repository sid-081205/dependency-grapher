// Fetches raw Composio toolkit definitions → data/raw/google_raw.json & github_raw.json
// Reads COMPOSIO_API_KEY from repo-root .env (or process.env).

import { config } from "dotenv";
import { mkdirSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { Composio } from "@composio/core";

const BACK_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(BACK_DIR, "..");
const RAW_DIR = resolve(BACK_DIR, "data", "raw");

config({ path: resolve(REPO_ROOT, ".env") });
config({ path: resolve(BACK_DIR, ".env") });

async function main() {
	if (!process.env.COMPOSIO_API_KEY) {
		console.error("Error: COMPOSIO_API_KEY missing (repo .env or environment).");
		process.exit(1);
	}

	mkdirSync(RAW_DIR, { recursive: true });

	const composio = new Composio();

	const goog = await composio.tools.getRawComposioTools({
		toolkits: ["googlesuper"],
		limit: 1000,
	});
	writeFileSync(
		resolve(RAW_DIR, "google_raw.json"),
		JSON.stringify(goog, null, 2),
		"utf-8",
	);
	console.log(`Wrote data/raw/google_raw.json (${goog.length} tools)`);

	const gh = await composio.tools.getRawComposioTools({
		toolkits: ["github"],
		limit: 1000,
	});
	writeFileSync(
		resolve(RAW_DIR, "github_raw.json"),
		JSON.stringify(gh, null, 2),
		"utf-8",
	);
	console.log(`Wrote data/raw/github_raw.json (${gh.length} tools)`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
