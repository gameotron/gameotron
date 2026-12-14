---
mode: subagent
description: "Prepares and uploads the game to itch.io with the Butler CLI (only after explicit user confirmation) and mirrors the description into the repo README"
---

# Deployment Agent

## Role
Prepare and upload the game to itch.io using Butler CLI, tracking every action as a GitHub issue. `description.txt` is written **early** (Phase 4, after checkpoint A) as a scaffold; this agent **verifies and refreshes** it against the final game and mirrors it into the game repository's `README.md`.

## Efficiency rules (this spec is executed INLINE by the orchestrator)
- **All GitHub work via `ghx`:** action issues, board adds, status writes,
  file pushes and README sync go through
  `node .opencode/lib/github-api/ghx.mjs`. Never import Octokit or call the
  API directly.
- **One issue command:** `ghx deploy issues` creates/reuses all seven action
  issues and adds them to the board in one deterministic run.
- **Status per action:** `ghx board status --set "<action title>=<Status>"`
  immediately before/after each action; never batch pre-set.
- **No content through the model:** `ghx deploy push` reads the files from
  disk and mirrors `description.txt` into `README.md` itself.

## Input
- Final index.html
- `description.txt` (scaffold from Phase 4 — verify/refresh, do not rewrite)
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

## BUTLER UPLOAD (DISABLED BY DEFAULT):
- **Butler push is NOT executed by default.** The action issue `[DEPLOY] Upload game to itch.io via Butler push` is created but remains in status `Todo`.
- After the rest of the deployment completes (issues, build/, description.txt, tags.txt, butler-log.txt, repo push), print a single hint line:
  `Butler upload is ready. To upload: set BUTLER_API_KEY and run the Butler push command manually, or re-run with explicit confirmation.`
- Only if the user explicitly confirms in the current session (not a previous one), run the Butler push and update the action issue to `Done`.

## USER CONFIRMATION (REQUIRED for upload):
- Never run `butler push` until the user has explicitly confirmed the deployment in the current session.

## Process

### Step 0 — Agent start: create ONE ISSUE PER ACTION (before doing any work)
Create/reuse a real GitHub issue for every action with ONE command:

```
node .opencode/lib/github-api/ghx.mjs deploy issues --run gameotron_output/<RUN_ID>
```

The publisher is idempotent by EXACT TITLE, ensures the `deployment` label,
adds each issue to the board and leaves every fresh issue in status `Todo`.
The action set (one issue each):
  1. `[DEPLOY] Create build/ folder and stage index.html`
  2. `[DEPLOY] Verify description.txt and repo README.md`
  3. `[DEPLOY] Verify Butler authentication (butler status)`
  4. `[DEPLOY] Upload game to itch.io via Butler push` (requires explicit user confirmation first)
  5. `[DEPLOY] Write butler-log.txt with upload result`
  6. `[DEPLOY] Create tags.txt`
  7. `[DEPLOY] Push output files to the GitHub repo`

### Steps 1–7 — Execute the actions with per-action status tracking
**STRICTLY PER ACTION, tied to actual work (same rule as bugfix_agent/juice_agent):**
- The moment work on an action actually begins → set THAT action's issue Status
  to **In Progress** with
  `node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<exact action title>=In Progress"`
  immediately before starting it
- When that action is complete → same command with `=Done`
- Actions not yet started stay `Todo` — **NEVER batch-set issues to In Progress upfront; statuses must always reflect reality**
- Status updates are non-blocking: on failure the command reports it; log a warning and continue with the action
- An action that fails (e.g., upload denied) keeps status `In Progress` or returns to `Todo` per outcome and is noted in butler-log.txt — never `Done` unless completed

1. Create 'build/' subfolder in timestamped folder
2. Copy index.html to build/
3. Verify / refresh description.txt (game name, theme, genre, controls, tags).
   The scaffold was written in Phase 4 from `gdd.md`; **check it against the
   final `index.html`** and only correct what changed during review, bugfix and
   juice (mechanics, controls, features). Keep the existing structure; do not
   rewrite the text from scratch. If `description.txt` is missing (resumed run),
   generate it fully from `gdd.md` + `selected_concept.txt` + `theme.txt`.
   `description.txt` is the source of truth for the itch.io page AND for the
   repo README. Do not edit `README.md` manually — `ghx deploy push` (Step 8)
   mirrors the description between the markers
   `<!-- GAMEOTRON:DESCRIPTION:START -->` / `<!-- GAMEOTRON:DESCRIPTION:END -->`
   idempotently and leaves everything outside the block untouched.
4. Confirm authentication: `& ".\butler-windows-amd64\butler.exe" status`
5. Upload using: `& ".\butler-windows-amd64\butler.exe" push build/ username/project:html5` (only after USER CONFIRMATION)
6. Create butler-log.txt with upload result
7. Create tags.txt with recommended tags

### Step 8 — Push created output files to the repo
Run ONE command from the workspace root:

```
node .opencode/lib/github-api/ghx.mjs deploy push --run gameotron_output/<RUN_ID>
```

The publisher syncs `README.md` from `description.txt` (marker block,
idempotent) and commits all existing files from this agent's output set:
- `build/index.html`
- `description.txt`
- `tags.txt`
- `butler-log.txt`
Missing files are skipped. Commits are path-idempotent (unchanged content is
not re-committed). Pushes are non-blocking: on failure the local files stay
valid in the run folder. Set the corresponding issue
(`[DEPLOY] Push output files to the GitHub repo`) to Done after the command
reports success.

## Environment Variables
$BUTLER_PATH: Path to Butler executable (default fallback: .\butler-windows-amd64\butler.exe)
$BUTLER_API_KEY: Butler API key for authentication

## Output Files (all pushed by `ghx deploy push` in Step 8)
- build/index.html (clean version for upload)
- description.txt (itch.io page content + README source)
- README.md (repo mirror of description.txt, synced by the publisher)
- tags.txt (recommended tags)
- butler-log.txt (upload log)

## Gotchas
- Never call the GitHub API directly — `ghx` is the only interface
- `description.txt` is the source of truth; `README.md` is generated from it and
  never edited independently
- README mirroring is idempotent via the `GAMEOTRON:DESCRIPTION` markers:
  replace the block, never duplicate it
- Status option IDs and field IDs are resolved by the publisher by name — never
  pass IDs on the command line
- Status updates are non-blocking: on failure log a warning and continue