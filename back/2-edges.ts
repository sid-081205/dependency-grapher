// ============================================================
// 2-edges.ts — Build dependency edges
//
// CORE RULE: A producer tool can only satisfy a param that
// relates to the producer's OWN entity.
//
// LIST_ISSUES (entity: "issue") can satisfy:
//   ✅ issue_number, issue_id
//   ❌ branch, runner_id, migration_id
//
// This is enforced by paramMatchesEntity() which checks whether
// a param name is plausibly an output of a tool with a given entity.
// ============================================================

import type { Edge } from "./types.js";
import type { ParseResult, ParsedTool } from "./1-parse.js";

// --- Params to skip entirely (user/session context, not tool-to-tool) ---
const SKIP_PARAMS = new Set([
  "owner", "repo", "username", "org", "organization", "user_id", "account_id",
  "sender", "recipient",
  "body", "message", "text", "content", "title", "subject", "description",
  "comment", "query", "q", "search", "name", "emails", "labels", "assignees",
  "apps", "permission", "permissions", "key", "ref", "sha",
  "format", "limit", "page", "per_page", "sort", "order", "direction",
  "state", "filter", "max_results", "page_size", "page_token", "fields",
  "include", "since", "until", "data_type", "type",
]);

function isEntityRef(name: string): boolean {
  if (SKIP_PARAMS.has(name)) return false;
  return true; // we'll filter by paramMatchesEntity instead of a regex
}

function singularize(w: string): string {
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.endsWith("ses") || w.endsWith("xes") || w.endsWith("zes") || w.endsWith("ches") || w.endsWith("shes")) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

// ============================================================
// paramMatchesEntity — THE KEY FUNCTION
//
// Given a producer's entity (e.g. "issue", "pull_request", "file",
// "calendar", "thread", "label", "deployment") and a consumer's
// required param name (e.g. "issue_number", "pull_number", "file_id"),
// does this producer plausibly output this param?
//
// Rules:
// 1. The param name must CONTAIN the entity or a known alias
//    e.g. entity "issue" matches params "issue_number", "issue_id"
//    e.g. entity "pull_request" matches "pull_number" via alias
//
// 2. OR the param is a generic ID-like field ("id", "number") and
//    the producer's entity matches the consumer's entity exactly
// ============================================================

const ENTITY_ALIASES: Record<string, string[]> = {
  // entity → what it might appear as in param names
  pull_request: ["pull_request", "pull", "pr"],
  repository: ["repository", "repo"],
  organization: ["organization", "org"],
  workflow_run: ["workflow_run", "run"],
  issue: ["issue"],
  milestone: ["milestone"],
  label: ["label"],
  comment: ["comment"],
  review: ["review"],
  gist: ["gist"],
  team: ["team"],
  branch: ["branch"],
  deployment: ["deployment"],
  release: ["release"],
  invitation: ["invitation"],
  migration: ["migration"],
  check_run: ["check_run"],
  check_suite: ["check_suite"],
  workflow: ["workflow"],
  codespace: ["codespace"],
  project: ["project"],
  discussion: ["discussion"],
  commit: ["commit"],
  runner: ["runner"],
  // Google Super entities
  calendar: ["calendar", "cal"],
  event: ["event"],
  thread: ["thread"],
  file: ["file"],
  document: ["document", "doc"],
  spreadsheet: ["spreadsheet", "sheet"],
  presentation: ["presentation", "pres"],
  drive: ["drive", "team_drive"],
  album: ["album"],
  media_item: ["media_item", "media"],
  task: ["task"],
  task_list: ["task_list", "tasklist"],
  filter: ["filter"],
  draft: ["draft"],
  label_to_email: ["label", "message"],
  permission: ["permission"],
  property: ["property"],
  revision: ["revision"],
  reply: ["reply"],
  parent: ["parent"],
  child: ["child"],
  chart: ["chart"],
  header: ["header"],
  footer: ["footer"],
  named_range: ["named_range"],
  paragraph_bullet: ["paragraph_bullet"],
  enrichment: ["enrichment"],
  table: ["table"],
  sheet: ["sheet"],
  contact: ["contact"],
  channel: ["channel"],
};

function paramMatchesEntity(paramName: string, producerEntity: string): boolean {
  const p = paramName.toLowerCase();

  // Get all aliases for the producer entity
  const aliases = ENTITY_ALIASES[producerEntity] || [producerEntity];
  // Also always include the entity itself and its singular form
  const allAliases = new Set([producerEntity, singularize(producerEntity), ...aliases]);

  for (const alias of allAliases) {
    // param starts with entity: "issue_number", "issue_id"
    if (p.startsWith(alias + "_")) return true;
    if (p.startsWith(alias + "s_")) return true;
    // param equals entity reference: "issue_number" contains "issue"
    if (p === alias + "id" || p === alias + "_id") return true;
    if (p === alias + "_number") return true;
    if (p === alias + "_slug") return true;
    // param IS the entity-derived ID: "albumId", "fileId", "driveId", "spreadsheetId"
    // camelCase: param like "albumId" where alias is "album"
    const camelId = alias.replace(/_(\w)/g, (_, c) => c.toUpperCase()) + "Id";
    if (p === camelId.toLowerCase()) return true;
    // Also check without case: "spreadsheetid" matches entity "spreadsheet"
    if (p === alias.replace(/_/g, "") + "id") return true;
  }

  // Generic: "id" only matches if consumer and producer share exact entity
  // This is handled by the caller (pass1 checks entity match)
  if (p === "id" || p === "number") return true; // only when called from same-entity context

  return false;
}

// ============================================================
// PASS 1: Same-entity clustering with param validation
//
// Producer entity matches consumer entity (exact or contains),
// AND the param must be plausibly produced by that entity type.
// ============================================================

function pass1(tools: Record<string, ParsedTool>, keys: Set<string>): Edge[] {
  const edges: Edge[] = [];

  // Index producers by (toolkit, entity)
  const producersByEntity = new Map<string, ParsedTool[]>();
  for (const t of Object.values(tools)) {
    if (!t.entity || !t.isProducer) continue;
    const ck = `${t.toolkit}:${t.entity}`;
    if (!producersByEntity.has(ck)) producersByEntity.set(ck, []);
    producersByEntity.get(ck)!.push(t);
  }

  for (const consumer of Object.values(tools)) {
    if (!consumer.entity) continue;

    for (const req of consumer.requiredInputs) {
      if (SKIP_PARAMS.has(req.name)) continue;

      for (const [ck, producers] of producersByEntity) {
        const parts = ck.split(":");
        const tk = parts[0]!;
        const prodEntity = parts.slice(1).join(":"); // handle colons in entity names
        if (tk !== consumer.toolkit) continue;

        // Entity must match
        const consEntity = consumer.entity;
        const entityMatches = consEntity === prodEntity
          || consEntity.endsWith(`_${prodEntity}`)
          || consEntity.startsWith(`${prodEntity}_`);
        if (!entityMatches) continue;

        // AND the param must be something this entity type produces
        if (!paramMatchesEntity(req.name, prodEntity)) continue;

        for (const producer of producers) {
          if (producer.slug === consumer.slug) continue;
          const k = `${producer.slug}→${consumer.slug}:${req.name}`;
          if (keys.has(k)) continue;
          keys.add(k);
          edges.push({
            from: producer.slug, to: consumer.slug, param: req.name,
            confidence: "high",
            reason: `'${consumer.slug}' requires '${req.name}' which is an output field of '${producer.slug}'`,
          });
        }
      }
    }
  }
  return edges;
}

// ============================================================
// PASS 2: Input description cross-references
// ============================================================

function pass2(tools: Record<string, ParsedTool>, keys: Set<string>): Edge[] {
  const edges: Edge[] = [];

  for (const consumer of Object.values(tools)) {
    for (const req of consumer.requiredInputs) {
      if (!req.description || SKIP_PARAMS.has(req.name)) continue;
      const desc = req.description.toLowerCase();

      for (const producer of Object.values(tools)) {
        if (producer.slug === consumer.slug) continue;
        if (producer.toolkit !== consumer.toolkit) continue;

        const prodNameLower = producer.name.toLowerCase();
        if (prodNameLower.length > 5 && desc.includes(prodNameLower)) {
          const k = `${producer.slug}→${consumer.slug}:${req.name}`;
          if (keys.has(k)) continue;
          keys.add(k);
          edges.push({
            from: producer.slug, to: consumer.slug, param: req.name,
            confidence: "high",
            reason: `'${consumer.slug}' requires '${req.name}' which is an output field of '${producer.slug}'`,
          });
        }
      }
    }
  }
  return edges;
}

// ============================================================
// PASS 3: Entity-param inference
//
// Consumer requires "calendar_id" → entity "calendar" → find
// producers with entity "calendar" in the same toolkit.
//
// This catches cross-entity dependencies that Pass 1 misses
// (e.g. consumer entity is "event" but needs "calendar_id").
// ============================================================

const PARAM_ENTITY_MAP: Record<string, string[]> = {
  pull_number: ["pull_request"],
  issue_number: ["issue"],
  issue_id: ["issue"],
  project_number: ["project", "user_project"],
  project_id: ["project"],
  comment_id: ["comment", "issue_comment", "commit_comment", "review_comment", "gist_comment", "discussion_comment"],
  invitation_id: ["repository_invitation", "invitation"],
  hook_id: ["organization_webhook", "webhook"],
  run_id: ["workflow_run"],
  workflow_id: ["workflow"],
  check_run_id: ["check_run"],
  deployment_id: ["deployment"],
  release_id: ["release"],
  gist_id: ["gist"],
  team_slug: ["team"],
  milestone_number: ["milestone"],
  discussion_number: ["discussion"],
  pull_request_review_id: ["review", "pull_request_review"],
  // Google Super specific
  calendar_id: ["calendar", "calendar_list"],
  event_id: ["event"],
  thread_id: ["thread"],
  file_id: ["file"],
  fileId: ["file"],
  document_id: ["document"],
  spreadsheet_id: ["spreadsheet"],
  spreadsheetId: ["spreadsheet", "filter"],
  sheet_id: ["sheet", "google_sheet1"],
  presentation_id: ["presentation"],
  drive_id: ["drive"],
  driveId: ["drive"],
  album_id: ["album"],
  albumId: ["album", "media_item"],
  task_id: ["task"],
  tasklist_id: ["task_list", "task"],
  filter_id: ["filter"],
  label_id: ["label"],
  message_id: ["message", "email"],
  draft_id: ["draft"],
  permission_id: ["permission"],
  rule_id: ["acl"],
  revision_id: ["revision"],
  reply_id: ["reply"],
  folderId: ["child", "parent", "file", "folder"],
  childId: ["child"],
  parentId: ["parent"],
  footer_id: ["footer"],
  header_id: ["header"],
  teamDriveId: ["team_drive", "drive"],
  property_key: ["property"],
  propertyKey: ["property"],
  chart_id: ["chart"],
  secret_name: ["organization_secret", "secret", "repository_secret"],
  branch: ["branch", "branch_protection", "status_check_context", "access_restriction"],
  runner_id: ["runner", "self_hosted_runner"],
  column_id: ["project_column"],
  pages_deployment_id: ["github_pages_deployment", "deployment"],
  commit_sha: ["commit"],
  head_sha: ["check_run", "check_suite"],
  repository_id: ["repository", "app_installation"],
  installation_id: ["app_installation"],
  role_id: ["organization_role"],
  environment_name: ["environment"],
  package_type: ["package"],
};

function paramToEntities(paramName: string): string[] {
  if (PARAM_ENTITY_MAP[paramName]) return PARAM_ENTITY_MAP[paramName]!;

  // Auto-derive: strip suffixes to get entity name
  const stripped = paramName
    .replace(/Id$/, "")  // camelCase "fileId" → "file"
    .replace(/(_id|_number|_num|_key|_slug|_sha|_ref|_node_id)$/, "");

  if (!stripped || stripped === paramName) return [];
  return [stripped, singularize(stripped)];
}

function pass3(tools: Record<string, ParsedTool>, keys: Set<string>): Edge[] {
  const edges: Edge[] = [];

  // Index: (toolkit, entity) → producer tools
  const producerIndex = new Map<string, ParsedTool[]>();
  for (const t of Object.values(tools)) {
    if (!t.isProducer || !t.entity) continue;
    const ck = `${t.toolkit}:${t.entity}`;
    if (!producerIndex.has(ck)) producerIndex.set(ck, []);
    producerIndex.get(ck)!.push(t);
  }

  for (const consumer of Object.values(tools)) {
    for (const req of consumer.requiredInputs) {
      if (SKIP_PARAMS.has(req.name)) continue;

      const entities = paramToEntities(req.name);
      if (entities.length === 0) continue;

      for (const entity of entities) {
        const ck = `${consumer.toolkit}:${entity}`;
        const producers = producerIndex.get(ck);
        if (!producers) continue;

        for (const producer of producers) {
          if (producer.slug === consumer.slug) continue;
          const k = `${producer.slug}→${consumer.slug}:${req.name}`;
          if (keys.has(k)) continue;
          keys.add(k);
          edges.push({
            from: producer.slug, to: consumer.slug, param: req.name,
            confidence: "medium",
            reason: `'${consumer.slug}' requires '${req.name}' which is an output field of '${producer.slug}'`,
          });
        }
      }
    }
  }
  return edges;
}

// --- Main export ---
export function buildEdges(parsed: ParseResult): { edges: Edge[]; edgeKeys: Set<string> } {
  const { tools } = parsed;
  console.log(`🔍 Edge discovery across ${Object.keys(tools).length} tools\n`);

  const keys = new Set<string>();
  const all: Edge[] = [];

  const p1 = pass1(tools, keys); all.push(...p1);
  console.log(`Pass 1 (entity cluster):     ${p1.length} edges [HIGH]`);
  const p2 = pass2(tools, keys); all.push(...p2);
  console.log(`Pass 2 (desc cross-ref):     ${p2.length} edges [HIGH]`);
  const p3 = pass3(tools, keys); all.push(...p3);
  console.log(`Pass 3 (param→entity infer): ${p3.length} edges [MEDIUM]`);
  console.log(`\n📊 Deterministic total: ${all.length} (high: ${all.filter(e=>e.confidence==="high").length}, med: ${all.filter(e=>e.confidence==="medium").length})\n`);

  return { edges: all, edgeKeys: keys };
}
