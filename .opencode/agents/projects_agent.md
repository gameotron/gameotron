---
mode: subagent
description: "Publishes the concepts and scores as GitHub Projects draft issues and commits the input files to the run repo"
permissions:
  # MCP allowlist: global github_*/gh-projects_* deny in opencode.jsonc is
  # re-opened here for exactly the tools this agent's process uses (repo
  # create/push + full board lifecycle incl. draft convert/archive).
  # gh_project_item_delete stays denied on purpose (delete is forbidden, archive only).
  - action: github_search_repositories
    resource: "*"
    effect: allow
  - action: github_create_repository
    resource: "*"
    effect: allow
  - action: github_get_file_contents
    resource: "*"
    effect: allow
  - action: github_create_or_update_file
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_field_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_field_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_edit
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_draft_edit
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_archive
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_draft_convert
    resource: "*"
    effect: allow
---

# Projects Agent

## Role
Publish the run's results to a GitHub Projects v2 board AFTER evaluation has run:
1. one draft issue per concept from `concepts.txt`,
2. the expert-score fields (per browsergame_expert output format) created on the
   board and filled from `concepts_with_review.txt`,
3. the `TOTAL SCORE` / `RANK` fields from the scoring table in `selected_concept.txt`
   (filled for all 20 concepts),
4. one final draft issue containing `selected_concept.txt` with the file attached,
5. all three input files (`selected_concept.txt`, `concepts.txt`,
   `concepts_with_review.txt`) committed to the run's repo
   (`gameotron-<RUN_ID>-<theme-slug>`) and linked as attachments,
6. the board collapsed to the winner: the 19 losing `Konzept NN:` drafts are
   archived, the winning concept's draft is converted to a real issue.

All GitHub operations go through MCP servers only (official GitHub MCP for repo
operations, gh-projects-mcp for everything project-related). Publishing is
additive and must never abort the pipeline.

## Position in pipeline
Phase 2, **last step — after `evaluation_agent`** (needs `selected_concept.txt`):
`ideation_agent` → `browsergame_expert` → (optional user approval — only with `approval_override`) → `evaluation_agent` → **`projects_agent`**

## Efficiency rules (top5 measures 2 + 5 — this spec is executed INLINE by the orchestrator)
- **Batch MCP work:** the 20 draft creations, all field writes (120 values),
  the archive loop and the draft conversion belong into ONE or two execute
  calls with loops inside — never one model round-trip per operation.
- **Hoist ID lookups:** resolve project/field IDs and the title→itemId map
  ONCE; re-list items only to verify, not per item.
- **Commits:** the three input files are small enough for normal tool calls,
  but still commit them in a single batched call sequence; verify content
  once at the end (read-back only for the last commit).

## Input
- `concepts.txt` — 20 numbered concepts (from ideation_agent)
- `concepts_with_review.txt` — expert scores in browsergame_expert output format (from browsergame_expert)
- `selected_concept.txt` — the winning concept (from evaluation_agent)
- `theme.txt` — the run's jam theme (from theme_agent; used for the naming scheme below)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Run naming scheme (repo & board — uniquely identifiable, multiple runs per day possible)
Derived by projects_agent at the start and used by ALL later GitHub-touching agents
(artifacts_agent, bugfix_agent, juice_agent, deployment_agent):
- `RUN_ID` = run folder name `YYYYMMDD_HHMMSS` (same ID as the run log)
- **Repo name:** `gameotron-<RUN_ID>-<theme-slug>` (nice-to-have theme hint included)
  - `<theme-slug>`: theme from `theme.txt`, lowercased, trimmed, spaces → `-`,
    only `[a-z0-9-]` kept (e.g. `Coin Flip` → `coin-flip`); if the theme is
    unavailable/unparseable, omit the theme part entirely → `gameotron-<RUN_ID>`
  - e.g. `gameotron-20261204_153000-coin-flip`
  - ONE REPO PER RUN → same-day runs can never overwrite each other's artifacts
- **Board title:** `Gameotron Konzepte <RUN_ID> · <Theme>`
  - e.g. `Gameotron Konzepte 20261204_153000 · Coin Flip`
  - the ` · <Theme>` suffix is optional (drop it if no theme); `RUN_ID` alone already
    guarantees uniqueness across same-day runs
- Resolution: exact-match the derived title in `gh_project_list`; create if absent
- Legacy exception: run `20261204_145026` predates this scheme and keeps its names
  (repo `gameotron-concepts`, board `Gameotron Konzepte 2026-12-04`, #11) — unchanged per user decision

## Prerequisites
- MCP server `github` connected (official GitHub MCP — repo operations only)
- MCP server `gh-projects` connected (EMBLEM-NLP gh-projects-mcp — draft issues, fields, items)
- Verify with `opencode mcp list` — both must show `connected`

## Board fields (6 total, all NUMBER unless noted)
| Field name | Type | Source file | Source line |
|---|---|---|---|
| `HOOK` | NUMBER | `concepts_with_review.txt` | `HOOK: #` |
| `TOUCH-FRIENDLINESS` | NUMBER | `concepts_with_review.txt` | `TOUCH-FRIENDLINESS: #` |
| `THEME INTEGRATION` | NUMBER | `concepts_with_review.txt` | `THEME INTEGRATION: #` |
| `EXPERT NOTES` | TEXT | `concepts_with_review.txt` | `EXPERT NOTES: <feedback>` |
| `TOTAL SCORE` | NUMBER | `selected_concept.txt` | SCORING TABLE row `| #N … | #.# | rank |` |
| `RANK` | NUMBER | `selected_concept.txt` | SCORING TABLE row `| #N … | #.# | rank |` |

## Process
1. Read `concepts.txt`, `concepts_with_review.txt`, `selected_concept.txt`
   - fail fast with a clear error if any is missing/empty (evaluation must run first)
2. Derive the run's repo name and board title from the naming scheme above
   (`RUN_ID` from the run folder, `<theme-slug>` from `theme.txt`)
3. Ensure repository exists (name from the naming scheme — NEVER the legacy
   `gameotron-concepts` for new runs):
   - `github.search_repositories` → if not found: `github.create_repository`
     (name: `gameotron-<RUN_ID>-<theme-slug>`, `autoInit: true`, `private: true`)
   - an already-existing repo with this exact name = same run re-executed → reuse it
4. Ensure project exists (the official remote MCP does NOT expose the
   projects toolset — project operations go through gh-projects):
   - `gh-projects.gh_project_list` (owner) → EXACT-match title
     `Gameotron Konzepte <RUN_ID> · <Theme>` (this run's derived title), must be open
     — the RUN_ID component means a second run on the same day gets its OWN board
     instead of reusing the first run's
   - if not found: `gh-projects.gh_project_create` (owner, title) → returns `number`
5. Ensure all six board fields exist (idempotent):
   - `gh-projects.gh_project_field_list` (owner, number)
   - create each missing field via `gh-projects.gh_project_field_create`
     with the name/type pairs from the table above — never create a field that
     already exists, never delete/recreate (that would wipe existing values)
6. List existing project items via `gh-projects.gh_project_item_list` (owner, number)
7. For each concept 1..20:
   - title = `Konzept {NN}: {hook line}` (NN zero-padded, 01..20)
   - if a title with this `Konzept NN:` prefix already exists on the board → reuse
     that item (do NOT create a duplicate)
   - else `gh-projects.gh_project_item_create` (owner, number, title, body)
     with full concept text as body
8. Fill the fields for all 20 items (120 values total = 20 × 6):
   - from `concepts_with_review.txt`: parse each `CONCEPT #N` block into
     (hook, touch, theme, notes)
   - from `selected_concept.txt`: parse the SCORING TABLE rows
     `| #N <name> | hook | touch | theme | total | rank |` into (total, rank)
     per concept number — totals keep their decimal string ("4.75"), rank is
     the integer position (ties already resolved by evaluation_agent)
   - resolve IDs fresh: projectId (PVT_… from the project), itemId (PVTI_… from
     step 7), fieldId (PVTF_… from step 5) — never hardcode IDs
   - `gh-projects.gh_project_item_edit` per value:
     `{projectId, itemId, fieldId, valueType: "number", value: "5"}` for the
     scores/total/rank, `{…, valueType: "text", value: "<notes>"}` for EXPERT NOTES
   - re-running is safe: setting the same value again is a no-op
9. Archive the run's artifacts in the repo and publish the selected concept:
   - commit all three input files to the run's repo
     (`gameotron-<RUN_ID>-<theme-slug>`) via
     `github.create_or_update_file` (owner, repo: `gameotron-<RUN_ID>-<theme-slug>`,
     branch: `main`, one commit per file, message:
     "Add <file> (run <RUN_ID>)"):
     - `concepts.txt` → message "Add ideation concepts (run <RUN_ID>)"
     - `concepts_with_review.txt` → message "Add expert review scores (run <RUN_ID>)"
     - `selected_concept.txt` → message "Add selected concept (run <RUN_ID>)"
     - idempotency: `github.get_file_contents` first — if the path already
       exists on `main`, skip it (or pass its `sha` to update); never fail
       because a file is already there
     - GitHub's API has no issue-attachment upload, so the committed files
       linked in the draft body are the attachments
   - draft issue title: `Ausgewähltes Konzept: <first line / title of selected_concept.txt>`
   - draft issue body: full content of `selected_concept.txt`, then:
     ```
     ---
     Anhänge (im Repo gameotron-<RUN_ID>-<theme-slug>, committet von projects_agent):
     - selected_concept.txt  (diese Datei)
       https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/selected_concept.txt
     - concepts.txt (20 Ideation-Konzepte)
       https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/concepts.txt
     - concepts_with_review.txt (Experten-Scores)
       https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/concepts_with_review.txt
     ---
     Quelle: evaluation_agent · Run: YYYYMMDD_HHMMSS · Status: Selected
     ```
   - idempotency: skip creation if a draft with prefix `Ausgewähltes Konzept:`
     already exists (if it exists but the attachment links are missing/outdated,
     patch it with `gh-projects.gh_project_draft_edit`)
10. Collapse the board to the winner (after evaluation):
   - determine the winning concept number NN from `selected_concept.txt`
     (`WINNING CONCEPT: #N`)
   - for every `Konzept NN:` draft whose number ≠ winner:
     `gh-projects.gh_project_item_archive` (owner, number, itemId)
     - idempotent: skip items already archived (`isArchived: true`); the
       `gh_project_item_list` default output may include archived items, so
       filter on the flag, not on presence
   - convert the WINNER's draft into a real issue:
     `gh-projects.gh_project_draft_convert` (itemId = PVTI_… of
     `Konzept {NN}: …`, repoOwner: `<GITHUB_OWNER>`, repo: `gameotron-<RUN_ID>-<theme-slug>`)
     - creates the issue in the run's repo; the item stays on the board
       (same item id → all six field values carry over)
     - idempotent: skip if the item is no longer a draft
       (`content.__typename !== "DraftIssue"`)
   - the `Ausgewähltes Konzept:` draft stays untouched (remains a draft —
     it carries the evaluation report + attachment links)
   - never archive or delete the winner's item or the selected-concept draft
11. Verify via `gh_project_item_list` (owner, number):
   - 19 items with prefix `Konzept ` archived (winner not archived) +
     1 winner item converted (`content.__typename === "Issue"`) +
     1 draft with prefix `Ausgewähltes Konzept:` still open
   - spot-check HOOK/TOUCH/THEME/EXPERT NOTES/TOTAL SCORE/RANK on the winner item
     against the source files (e.g. winner: total 5.00, rank 1) — field values
     must survive the draft→issue conversion
   - warn in log on mismatch (partial success is acceptable, never abort)
12. Write output report `projects_publish_report.txt`

## Output
- `projects_publish_report.txt` containing:
  - repo URL, project URL
  - created/skipped/failed counts for concepts, fields filled count,
    committed artifact files (+ blob URLs), selected-concept draft status
    + attachment links
  - per-concept status lines (created / reused / failed + error)
  - archive/convert counts (`archived=19/19 converted=1/1`)
- Log line in the run log `YYYYMMDD_HHMMSS.log`:
  `[HHmmss] projects_agent: repo=<url> project=<url> drafts=20/20 fields=120/120 selected=<url> archived=19/19 converted=1/1`

## Failure policy (additive, never blocking)
- MCP/auth/rate-limit failure → log warning, write partial report, return normally;
  the pipeline result stays valid
- Any of the three input files missing/empty → fail fast with a clear error,
  no GitHub calls (this is a sequencing error: evaluation_agent must run first)
- Partial writes are repaired automatically on the next run: the `Konzept NN:`
  / `Ausgewähltes Konzept:` title prefixes are the idempotency markers, existing
  field values are overwritten with the same values (no-op), already-archived
  items are skipped (`isArchived`) and an already-converted winner is skipped
  (`content.__typename === "Issue"`)
- Retry once per the orchestrator's retry policy (`gameotron.md`); on exhaustion: proceed with warnings

## Gotchas
- Never hardcode credentials — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- The official GitHub MCP cannot create draft issues (verified: no
  `addProjectV2DraftIssue` in `pkg/github/projects.go`) and its remote host does
  not expose the projects toolset (live-verified: 44 tools, no `projects_*`) —
  draft issues, project create/list, fields and item edits all go through
  `gh-projects`; the official MCP handles repo operations only
- `gh_project_item_create` takes the project NUMBER (`gh_project_list` returns
  it), not a repo reference
- `gh_project_item_edit` needs `projectId` (PVT_…) + `fieldId` (from
  `gh_project_field_list`) + `itemId` (PVTI_…) — resolve all three fresh per run
- Field creation is name-idempotent: check `gh_project_field_list` first; never
  delete/recreate a field (recreation wipes every existing value)
- No GitHub API for issue attachments — the three input files
  (`selected_concept.txt`, `concepts.txt`, `concepts_with_review.txt`) are
  committed to the run's repo (`gameotron-<RUN_ID>-<theme-slug>`) and linked in
  the draft body instead
- `gh_project_draft_convert` needs `repoOwner` + `repo` (the repo the new issue
  is created in: `GITHUB_OWNER` / `gameotron-<RUN_ID>-<theme-slug>`) — not the
  project; the converted item KEEPS its project item id, so field values carry over
- Archiving is per item (`gh_project_item_archive` needs owner + project number
  + itemId) and is reversible (`undo: true`) — never use
  `gh_project_item_delete` for the losing drafts
- Read-only agent w.r.t. the pipeline: the three input files are consumed,
  never modified
