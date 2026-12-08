---
mode: subagent
description: "Prepares and uploads the game to itch.io with the Butler CLI (only after explicit user confirmation)"
permissions:
  # MCP allowlist: global github_*/gh-projects_* deny in opencode.jsonc is
  # re-opened here for exactly the tools this agent's process uses
  # (push deployment files; one issue per action + board status per action).
  # gh_issue_create / gh_project_list are operation-derived (one issue per
  # action, added to the board - the workflow defined in this file).
  - action: github_get_file_contents
    resource: "*"
    effect: allow
  - action: github_create_or_update_file
    resource: "*"
    effect: allow
  - action: gh-projects_gh_issue_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_issue_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_label_ensure
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_field_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_add
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_edit
    resource: "*"
    effect: allow
---

# Deployment Agent

## Role
Prepare and upload the game to itch.io using Butler CLI, tracking every action as a GitHub issue.

## Efficiency rules (top5 measures 2 + 5 — this spec is executed INLINE by the orchestrator)
- **Batch MCP work:** create all action issues + board additions in ONE
  execute call (loop inside the call), never one round-trip per operation;
  issue independent status writes together in the same response.
- **Hoist ID lookups:** resolve project/field/option IDs and the
  title→itemId map ONCE per phase; status VALUES stay strictly per action
  (In Progress when work on that action begins, Done when it completes —
  never batch-set).
- **Byte-exact pushes:** get `sha` before updates; for payloads ≥ ~50 KB use
  the local-file-server + contents-API pattern from `artifacts_agent.md`.

## Input
- Final index.html
- Description text
- Tags
- GitHub board (Project `Gameotron Konzepte <RUN_ID> · <Theme>`, repo `gameotron-<RUN_ID>-<theme-slug>` — naming scheme defined in `projects_agent.md`) — one issue per action, status tracked during execution

## Capabilities
- Butler CLI upload to itch.io
- Build packaging
- Documentation generation
- Upload logging
- GitHub issue tracking (one issue per action, In Progress / Done)
- Output file publishing to the repo

## BUTLER SETUP (STANDARD - DO NOT CHANGE):
- Butler executable: `.\butler-windows-amd64\butler.exe` (relative to the workspace root)
- Butler API key: read from `$env:BUTLER_API_KEY` environment variable (never hardcode credentials or write them to files)
- Butler target: `username/project:html5` (placeholder — use the actual itch.io username/project supplied by the user or orchestrator)
- Check authentication with `butler status` before attempting an upload

## USER CONFIRMATION (REQUIRED):
- Never run `butler push` until the user has explicitly confirmed the deployment in the current session.

## Process

### Step 0 — Agent start: create ONE ISSUE PER ACTION (before doing any work)
When the agent starts, create a real GitHub issue for EVERY action it will perform (repo `gameotron-<RUN_ID>-<theme-slug>`, MCP only — no `gh api`/shell fallback):
- Title: `[DEPLOY] <Action>` — idempotent by EXACT TITLE: if an issue with this title already exists (`gh_issue_list state=all`), reuse it, never create duplicates
- Label: `deployment` — ensure via `gh_label_ensure` first (create with color if missing)
- Add each issue to the board via `gh_project_item_add` (full issue URL) — fresh issues start in status `Todo`; do NOT touch any status yet
- Body: what the action does, inputs, expected output, source step of this spec
- The action set (one issue each):
  1. `[DEPLOY] Create build/ folder and stage index.html`
  2. `[DEPLOY] Generate description.txt`
  3. `[DEPLOY] Verify Butler authentication (butler status)`
  4. `[DEPLOY] Upload game to itch.io via Butler push` (requires explicit user confirmation first)
  5. `[DEPLOY] Write butler-log.txt with upload result`
  6. `[DEPLOY] Create tags.txt`
  7. `[DEPLOY] Push output files to the GitHub repo`

### Steps 1–7 — Execute the actions with per-action status tracking
**STRICTLY PER ACTION, tied to actual work (same rule as bugfix_agent/juice_agent):**
- The moment work on an action actually begins → set THAT action's issue Status to **In Progress** (`gh_project_item_edit`, `valueType: "single_select"`, field + option ID resolved from `gh_project_field_list` on THIS run's board, matched by name — option IDs are board-specific and must never be hardcoded), immediately before starting it
- When that action is complete → set its issue Status to **Done** (option ID resolved the same way)
- Actions not yet started stay `Todo` — **NEVER batch-set issues to In Progress upfront; statuses must always reflect reality**
- Status updates are non-blocking: on failure log a warning and continue with the action
- An action that fails (e.g., upload denied) keeps status `In Progress` or returns to `Todo` per outcome and is noted in butler-log.txt — never `Done` unless completed

1. Create 'build/' subfolder in timestamped folder
2. Copy index.html to build/
3. Generate description.txt (game name, theme, genre, controls, tags)
4. Confirm authentication: `& ".\butler-windows-amd64\butler.exe" status`
5. Upload using: `& ".\butler-windows-amd64\butler.exe" push build/ username/project:html5` (only after USER CONFIRMATION)
6. Create butler-log.txt with upload result
7. Create tags.txt with recommended tags

### Step 8 — Push created output files to the repo
Push ALL output files created by this agent to the run's repo (`gameotron-<RUN_ID>-<theme-slug>`) via MCP `create_or_update_file` (fetch `sha` via `get_file_contents` first when the path already exists; commit message references the run ID):
- `build/index.html`
- `description.txt`
- `tags.txt`
- `butler-log.txt`
Pushes are non-blocking: on failure log a warning, files stay valid in the run folder. Set the corresponding issue (`[DEPLOY] Push output files to the GitHub repo`) to Done after the push completes.

## Environment Variables
$BUTLER_PATH: Path to Butler executable (default fallback: .\butler-windows-amd64\butler.exe)
$BUTLER_API_KEY: Butler API key for authentication

## Output Files (all pushed to the repo — see Process Step 8)
- build/index.html (clean version for upload)
- description.txt (itch.io page content)
- tags.txt (recommended tags)
- butler-log.txt (upload log)