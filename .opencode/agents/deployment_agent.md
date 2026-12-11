---
mode: subagent
description: "Prepares and uploads the game to itch.io with the Butler CLI (only after explicit user confirmation) and mirrors the description into the repo README"
---

# Deployment Agent

## Role
Prepare and upload the game to itch.io using Butler CLI, tracking every action as a GitHub issue. The generated `description.txt` is also mirrored into the game repository's `README.md`.

## Efficiency rules (top5 measures 2 + 5 — this spec is executed INLINE by the orchestrator)
- **Batch API work:** create all action issues + board additions in ONE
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
- README mirroring (description.txt → repo README.md)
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
When the agent starts, create a real GitHub issue for EVERY action it will perform (repo `gameotron-<RUN_ID>-<theme-slug>`, API only — no `gh api`/shell fallback):
- Title: `[DEPLOY] <Action>` — idempotent by EXACT TITLE: if an issue with this title already exists (`getIssueByTitle`), reuse it, never create duplicates
- Label: `deployment` — ensure via `ensureLabel` first (create with color if missing)
- Add each issue to the board via `addIssueToProject` (full issue URL) — fresh issues start in status `Todo`; do NOT touch any status yet
- Body: what the action does, inputs, expected output, source step of this spec
- The action set (one issue each):
  1. `[DEPLOY] Create build/ folder and stage index.html`
  2. `[DEPLOY] Generate description.txt and repo README.md`
  3. `[DEPLOY] Verify Butler authentication (butler status)`
  4. `[DEPLOY] Upload game to itch.io via Butler push` (requires explicit user confirmation first)
  5. `[DEPLOY] Write butler-log.txt with upload result`
  6. `[DEPLOY] Create tags.txt`
  7. `[DEPLOY] Push output files to the GitHub repo`

### Steps 1–7 — Execute the actions with per-action status tracking
**STRICTLY PER ACTION, tied to actual work (same rule as bugfix_agent/juice_agent):**
- The moment work on an action actually begins → set THAT action's issue Status to **In Progress** (`editItemField`, `valueType: "single_select"`, field + option ID resolved from `listFields` on THIS run's board, matched by name — option IDs are board-specific and must never be hardcoded), immediately before starting it
- When that action is complete → set its issue Status to **Done** (option ID resolved the same way)
- Actions not yet started stay `Todo` — **NEVER batch-set issues to In Progress upfront; statuses must always reflect reality**
- Status updates are non-blocking: on failure log a warning and continue with the action
- An action that fails (e.g., upload denied) keeps status `In Progress` or returns to `Todo` per outcome and is noted in butler-log.txt — never `Done` unless completed

1. Create 'build/' subfolder in timestamped folder
2. Copy index.html to build/
3. Generate description.txt (game name, theme, genre, controls, tags).
   Immediately afterwards, mirror its content into `README.md` of the game
   repository (`gameotron-<RUN_ID>-<theme-slug>`):
   - `description.txt` is the source of truth; `README.md` is generated from it
     and never edited independently.
   - Read the current `README.md` via `getFileContents(repo, 'README.md')` —
     it returns the text content, or `null` when the file does not exist yet.
   - Build the full new file content by inserting the description between the
     markers `<!-- GAMEOTRON:DESCRIPTION:START -->` and
     `<!-- GAMEOTRON:DESCRIPTION:END -->`:
     * markers present → replace only the block between them
     * file exists without markers → append the block
     * file missing → create it with the block
   - Leave all content outside the markers untouched. The block body is the
     `description.txt` content verbatim.
   - Commit the full merged content with
     `commitFile(repo, 'README.md', mergedContent, message)` (message
     references the run ID). `commitFile` fetches the current `sha` itself and
     skips the commit when the content is unchanged — call it, don't guard it.
   - On failure log a warning, keep the action `In Progress`, and keep the
     local `description.txt` as the valid artifact.
4. Confirm authentication: `& ".\butler-windows-amd64\butler.exe" status`
5. Upload using: `& ".\butler-windows-amd64\butler.exe" push build/ username/project:html5` (only after USER CONFIRMATION)
6. Create butler-log.txt with upload result
7. Create tags.txt with recommended tags

### Step 8 — Push created output files to the repo
Push ALL output files created by this agent to the run's repo (`gameotron-<RUN_ID>-<theme-slug>`) via `commitFile` (fetch `sha` via `getFileContents` first when the path already exists; commit message references the run ID):
- `build/index.html`
- `description.txt`
- `README.md` (already committed in Step 3 — verify presence via
  `getFileContents`; do not write it again here)
- `tags.txt`
- `butler-log.txt`
Pushes are non-blocking: on failure log a warning, files stay valid in the run folder. Set the corresponding issue (`[DEPLOY] Push output files to the GitHub repo`) to Done after the push completes.

## Environment Variables
$BUTLER_PATH: Path to Butler executable (default fallback: .\butler-windows-amd64\butler.exe)
$BUTLER_API_KEY: Butler API key for authentication

## Output Files (all pushed to the repo — see Process Step 8)
- build/index.html (clean version for upload)
- description.txt (itch.io page content)
- README.md (repo mirror of description.txt, committed in Step 3)
- tags.txt (recommended tags)
- butler-log.txt (upload log)

## Gotchas
- Uses shared client from `.opencode/lib/github-api` (issues.ts, projects.ts, repos.ts)
- `getIssueByTitle()`, `createIssue()`, `ensureLabel()`, `addIssueToProject()`, `listFields()`, `editItemField()`, `commitFile()`, `getFileContents()` from the shared client
- Option IDs are board-specific — always resolve fresh per run
- Status updates are non-blocking: on failure log a warning and continue
- README mirroring is idempotent via the `GAMEOTRON:DESCRIPTION` markers: replace the block, never duplicate it; `commitFile` fetches the current `sha` and skips unchanged content, so just pass the full merged file
- Never let README drift from description.txt: if the description changes, update the README block in the same step