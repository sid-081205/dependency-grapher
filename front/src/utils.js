export const clean = s => s.replace(/^GOOGLESUPER_/,'').replace(/^GITHUB_/,'')
export const getPlatform = s => s.startsWith('GITHUB_') ? 'github' : 'google'

const GOOGLE_CATS = [
  ['calendar',    ['EVENT','CALENDAR','ATTENDEE','QUICK_ADD','PERMISSION']],
  ['email',       ['EMAIL','MAIL','MESSAGE','DRAFT','THREAD','LABEL','INBOX','SEND','FORWARD','FETCH_EMAIL']],
  ['drive',       ['FILE','FOLDER','DRIVE','COPY_FILE','MOVE_FILE','SHORTCUT','EDIT_FILE','DOWNLOAD','FIND_FILE','LIST_FILE','CREATE_FILE','DELETE_FILE','HIDE_DRIVE','TEAM_DRIVE']],
  ['docs',        ['DOCUMENT','HEADER','FOOTER','PARAGRAPH','NAMED_RANGE','TABLE','INSERT_TABLE','DELETE_TABLE','COPY_DOCUMENT','SEARCH_DOCUMENT']],
  ['sheets',      ['SPREADSHEET','SHEET','ROW','COLUMN','FILTER','CHART','BATCH_CLEAR','BATCH_UPDATE','LOOKUP','SEARCH_SPREADSHEET','CREATE_SPREADSHEET']],
  ['photos',      ['MEDIA','PHOTO','ALBUM','ENRICHMENT','BATCH_ADD_MEDIA','BATCH_GET_MEDIA','SEARCH_MEDIA','LIST_MEDIA']],
  ['tasks',       ['TASK','TASKLIST','TASK_LIST','BULK_INSERT']],
  ['comments',    ['COMMENT','REPLY','REPLIES']],
  ['permissions', ['PERMISSION','PROPERTY','REVISION','PARENT','CHILD','SHARING']],
  ['contacts',    ['CONTACT','CUSTOMER','PEOPLE']],
  ['meet',        ['TRANSCRIPT','CONFERENCE']],
]

const GITHUB_CATS = [
  ['repos',       ['REPOSITORY','REPO','MIGRATION','INVITATION','CACHE','FORK','CLONE']],
  ['issues',      ['ISSUE','ASSIGNEE','LABEL','MILESTONE','SUB_ISSUE']],
  ['pull requests',['PULL_REQUEST','PULL','REVIEW','MERGE','CODESPACE']],
  ['branches',    ['BRANCH','REFERENCE','REF','COMMIT','STATUS_CHECK','SHA','CHECK_RUN','CHECK_SUITE']],
  ['teams & orgs',['TEAM','ORG','ORGANIZATION','MEMBER','MEMBERSHIP','ROLE']],
  ['projects',    ['PROJECT','CARD','COLUMN','FIELD','ITEM','PROJECT_V2']],
  ['actions',     ['WORKFLOW','RUN','RUNNER','DEPLOYMENT','DEPLOY','PAGES','SECRET','VARIABLE','ENVIRONMENT']],
  ['gists',       ['GIST']],
  ['discussions',  ['DISCUSSION']],
  ['users',       ['USER','COLLABORATOR','ACCESS_RESTRICTION','APP_ACCESS','APP_INSTALLATION']],
]

export function getCategory(raw) {
  const u = raw.toUpperCase()
  const plat = getPlatform(raw)
  const cats = plat === 'github' ? GITHUB_CATS : GOOGLE_CATS
  for (const [cat, kws] of cats) {
    if (kws.some(k => u.includes(k))) return cat
  }
  return 'other'
}

export function buildData(edges) {
  const nodes = new Map()
  edges.forEach(e => {
    for (const r of [e.from, e.to]) {
      if (!nodes.has(r)) nodes.set(r, { raw: r, clean: clean(r), platform: getPlatform(r), category: getCategory(r) })
    }
  })
  const inc = {}, out = {}
  edges.forEach(e => { const f = clean(e.from), t = clean(e.to); out[f] = (out[f]||0) + 1; inc[t] = (inc[t]||0) + 1 })
  const tree = {}
  for (const n of nodes.values()) {
    if (!tree[n.platform]) tree[n.platform] = {}
    if (!tree[n.platform][n.category]) tree[n.platform][n.category] = []
    tree[n.platform][n.category].push(n)
  }
  return { tree, nodes, inc, out }
}
