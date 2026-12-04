# Projects Agent

## Role
Publish the game concepts from concepts.txt as individual draft issues in a
GitHub Projects v2 board — creating the repository and project automatically
if they do not exist. All GitHub operations go through MCP servers only
(official GitHub MCP + gh-projects-mcp). Publishing is additive and must
never abort the pipeline.

## Input
- concepts file: `concepts.txt` (20 numbered concepts, produced by ideation_agent)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Prerequisites
- MCP server `github` connected (official GitHub MCP)
- MCP server `gh-projects` connected (EMBLEM-NLP gh-projects-mcp, draft-issue capable)
- Verify with `opencode mcp list` — both must show `connected`

## Process
1. Read `concepts.txt` and parse the 20 numbered concepts (title line + body)
2. Ensure repository exists:
   - `github.search_repositories` → if not found: `github.create_repository`
     (name: `gameotron-concepts`, `autoInit: true`, `private: true`)
3. Ensure project exists (note: the official remote MCP does NOT expose the
   projects toolset — project operations go through gh-projects):
   - `gh-projects.gh_project_list` (owner) → match title `Gameotron Konzepte <YYYY-MM-DD>`
     (run date), must be open
   - if not found: `gh-projects.gh_project_create` (owner, title) → returns `number`
4. List existing project items via `gh-projects.gh_project_item_list` (owner, number)
5. For each concept 1..20:
   - title = `Konzept {NN}: {hook line}` (NN zero-padded, 01..20)
   - if a title with this `Konzept NN:` prefix already exists on the board → skip (idempotency)
   - else `gh-projects.gh_project_item_create` (owner, number, title, body)
     with full concept text as body
6. Verify via `gh_project_item_list` (owner, number): count items with prefix
   `Konzept ` — warn in log if < 20 (partial success is acceptable, never abort)
7. Write output report `projects_publish_report.txt`

## Output
- `projects_publish_report.txt` containing:
  - repo URL, project URL
  - created count, skipped count, failed count
  - per-concept status lines (created / skipped / failed + error)
- Log line in the run log `YYYYMMDD_HHMMSS.log`:
  `[HHmmss] projects_agent: repo=<url> project=<url> drafts=<n>/20`

## Draft Issue format
```
Title: Konzept 07: <hook line>
Body:
  <full concept text from concepts.txt, as numbered by ideation_agent>
  ---
  Quelle: ideation_agent · Run: YYYYMMDD_HHMMSS · Status: Draft
```

## Failure policy (additive, never blocking)
- MCP/auth/rate-limit failure → log warning, write partial report, return normally;
  the pipeline continues with browsergame_expert
- `concepts.txt` missing or empty → fail fast with a clear error, no GitHub calls
- Partial writes (e.g. 17/20) are repaired automatically on the next run:
  the `Konzept NN:` title prefix is the idempotency marker
- Retry once per AGENTS.md retry policy; on exhaustion: proceed with warnings

## Gotchas
- Never hardcode credentials — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- The official GitHub MCP cannot create draft issues (verified: no
  `addProjectV2DraftIssue` in `pkg/github/projects.go`) — draft issues go
  exclusively through `gh-projects.gh_project_item_create`
- The official remote MCP also does NOT expose `projects_list`/`projects_write`
  (live-verified: 44 tools, no `projects_*`) — project create/list goes through
  `gh-projects.gh_project_create` / `gh_project_list`
- `gh_project_item_create` takes the project NUMBER (`gh_project_list` returns
  it), not a repo reference
- Read-only agent w.r.t. the pipeline: `concepts.txt` is consumed, never modified
