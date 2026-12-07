# AGENTS.md

## Repo purpose

OpenCode agent workspace for Gameotron game jam. No source code — only agent `.md` files in `.opencode/agents/`. Each run produces a single-file `index.html` browser game deployed to itch.io via Butler.

## Architecture

```
.opencode/agents/
├── gameotron.md      ← Orchestrator (primary, outputs to timestamped/)
├── github_setup_agent.md   ← Preflight: env vars GITHUB_PAT/GITHUB_OWNER + MCP reachability (gates the pipeline)
├── theme_agent.md          ← Theme discovery (gameotron.whiterabbitfactory.com)
├── ideation_agent.md       ← Concept generation
├── projects_agent.md       ← Publishes concepts.txt as GitHub Projects draft issues
├── artifacts_agent.md       ← Publishes run artifacts (gdd/audio/visual/index.html/bugs) to repo + board
├── browsergame_expert.md   ← Expert concept review (@-mentionable)
├── evaluation_agent.md     ← Concept scoring and ranking
├── gdd_agent.md            ← Game Design Document
├── audio_agent.md          ← Audio direction
├── visual_agent.md         ← Visual direction
├── code_agent.md           ← Game implementation (single HTML file)
├── review_agent.md         ← Static code analysis
├── puppeteer_agent.md      ← Runtime testing (headless browser)
├── bugfix_agent.md         ← Bug fixing (surgical changes)
├── juice_agent.md          ← Game feel & polish (particles, screenshake, hit-stop, transitions)
├── deployment_agent.md     ← itch.io upload via Butler
```

- **MCP tool access is allowlisted per agent** — `opencode.jsonc` globally denies all `github_*` and `gh-projects_*` MCP tools; each GitHub-touching agent (`github_setup_agent`, `projects_agent`, `artifacts_agent`, `bugfix_agent`, `juice_agent`, `deployment_agent`) re-allows exactly the tools it uses via `permissions:` in its frontmatter (rule order: last match wins — agent rules apply after the global deny). Agents without GitHub work (including the orchestrator) carry no GitHub tools at all. **Any NEW MCP tool usage must be added to that agent's frontmatter allowlist, otherwise the call fails with a permission denial** — see the comment block in `opencode.jsonc` and the analysis file `mcp_tool_optimization_01.txt` (kept outside the repo)
- **No `opencode.json` for agents** — agents are invoked by name by the orchestrator, not auto-registered. Exception: `opencode.jsonc` in the repo root exists **only** to register the two MCP servers used by `projects_agent` (`github`, `gh-projects`); it contains no agent config, no secrets and **no machine paths** (only `{env:GITHUB_PAT}` and `{env:GH_PROJECTS_SERVER}` placeholders). `GH_PROJECTS_SERVER` points at the locally installed `gh-projects-mcp/server.mjs` — install + set it per `docs/setup-github.md` (Part D1/D2); Phase 0 fails with a clear message if it is missing
- **No npm/node/bun in this repo** — `.opencode/.gitignore` blocks `node_modules`, `package.json`, `package-lock.json`, `bun.lock`. Node.js is still a runtime prerequisite (it runs the `gh-projects` MCP server and Puppeteer) — see `docs/setup.md`
- **`trijam_gamedev.md` is a legacy orchestrator**, moved to `docs/legacy/trijam_gamedev.md` (no longer registered as an agent). Use `gameotron.md` (primary). Individual `.opencode/agents/*.md` files are authoritative.

## Usage

```
Use gameotron
Use gameotron with theme: Space Potato
Use gameotron with full controls
Use gameotron with theme: Cyber Pumpkin with full controls
Create game with theme: One Way Ticket
Use gameotron with approval_override
```

`approval_override` is the only way to enable the optional user approval gate
(default is NO approval — see "Pipeline order").

## Pipeline order (never deviate)

| Phase | Tasks | Notes |
|-------|-------|-------|
| 0. Preflight | `github_setup_agent` | Verifies env `GITHUB_PAT`/`GITHUB_OWNER` + MCP servers `github`/`gh-projects` (live read-only probes). On failure: message + **STOP the whole pipeline** (blocks every later phase until fixed) |
| 1. Discovery | `theme_agent` | Get Gameotron theme (or use theme override) |
| 2. Ideation | `ideation_agent` → `browsergame_expert` review → (optional user approval) → `evaluation_agent` → `projects_agent` | Expert scores HOOK/TOUCH/THEME (1-5); evaluation uses weighted scoring (HOOK 30%, TOUCH 25%, THEME 45%). **User approval is OPTIONAL:** default is NO approval — only when the request contains `approval_override` the user picks the concept before evaluation runs. `projects_agent` runs **after** evaluation: publishes `concepts.txt` as draft issues, fills the expert-score fields from `concepts_with_review.txt`, adds the `selected_concept.txt` draft (additive, skip on failure) |
| 3. Design | `gdd_agent` → `artifacts_agent` | Game Design Document; then `artifacts_agent` commits `gdd.md` + adds a `GDD:` draft issue (additive) |
| 4. Concept Art | `audio_agent` + `visual_agent` → `artifacts_agent` | **Parallel execution**; then `artifacts_agent` commits both direction files + one draft issue each (additive) |
| 5. Implementation & Review Loop | `code_agent` → `artifacts_agent` → [`review_agent` + `puppeteer_agent` → `artifacts_agent` → `bugfix_agent` → `artifacts_agent`] × N | Max 3 cycles; stop when no CRITICAL/HIGH/MEDIUM remain. `artifacts_agent` pushes `index.html` after `code_agent`/`bugfix_agent`, and after each review pass commits the review/test files + opens one real severity-labeled issue per bug (additive) |
| 5.5 Polish | `juice_agent` | Particles, screenshake, hit-stop, transitions, popups — surgical additions only |
| 6. Deployment | `deployment_agent` | Butler upload; user confirms first |

Execute **one agent at a time** (exception: audio + visual run in parallel). The user approval gate after concept review is **optional**: it only runs when the request contains `approval_override` (default = no approval).

## Game requirements

- Single `index.html` — all HTML, CSS, JS embedded, vanilla JS only
- Touch + mouse **both required**: `touchstart/touchmove/touchend` + `mousedown/mousemove/mouseup`
- `<meta name="viewport">` required; canvas scales to viewport; touch targets finger-sized
- Optional keyboard: WASD + arrow keys + Space (only when "full controls" or "keyboard support" explicitly requested)

## Bug severity levels

| Severity | Definition | Example |
|----------|------------|---------|
| CRITICAL | Game-breaking, crashes, unplayable | Infinite loops, state corruption, missing gameplay |
| HIGH | Features broken, incorrect logic | Wrong physics, missing required features, race conditions |
| MEDIUM | Visual glitches, minor UX issues | Animation bugs, toast freeze |
| LOW | Code style, optimization | Unused variables, magic numbers, typos |

## Retry policy

| Agent | Retries | On exhaustion |
|-------|---------|---------------|
| github_setup_agent | 1 (MCP probes only; env-var failures are not retryable) | Stop pipeline, message with fix instructions |
| theme_agent | 2 | Ask user for theme override |
| ideation_agent | 1 | Abort pipeline |
| projects_agent | 1 | Proceed with warnings (publish is additive; `concepts.txt` stays valid) |
| artifacts_agent | 1 | Proceed with warnings (publish is additive; run artifacts stay valid) |
| evaluation_agent | 1 | Abort pipeline |
| gdd_agent | 0 | Abort immediately |
| code_agent | 0 | Abort immediately |
| review_agent | 1 | Abort pipeline |
| puppeteer_agent | 1 | Skip testing |
| bugfix_agent | 1 | Proceed with warnings |
| juice_agent | 1 | Skip juice pass, proceed to deployment |
| deployment_agent | 2 | Skip upload |

## Theme discovery

1. Fetch `http://gameotron.whiterabbitfactory.com/theme.html` → parse theme after "The THEME is:" until linebreak, trimmed
2. **Validation (critical):** fetch up to 3 times; all parses must be non-empty and identical. On failure/inconsistency after retries → ask user for theme override

### Theme override

Syntax: `"with theme: X"`, `"theme: X"`, or `"Create game with theme: X"`. Skips theme_agent, passes theme directly to ideation_agent.

## Run naming scheme (repo & board)

Unique per run — several runs on the same day never collide. Derived by `projects_agent` (from the run folder + `theme.txt`) and used by ALL GitHub-touching agents (`projects_agent`, `artifacts_agent`, `bugfix_agent`, `juice_agent`, `deployment_agent`):

| Object | Pattern | Example |
|--------|---------|---------|
| Run ID | `YYYYMMDD_HHMMSS` (= run folder / log name) | `20261204_153000` |
| Repo | `gameotron-<RUN_ID>-<theme-slug>` (theme part omitted if no theme) | `gameotron-20261204_153000-coin-flip` |
| Board title | `Gameotron Konzepte <RUN_ID> · <Theme>` (` · <Theme>` optional) | `Gameotron Konzepte 20261204_153000 · Coin Flip` |

- `<theme-slug>`: theme lowercased/trimmed, spaces → `-`, only `[a-z0-9-]` kept (`Coin Flip` → `coin-flip`)
- One repo + one board per run: exact-title match in `gh_project_list`, create if absent — a second same-day run gets its OWN board and repo
- **Legacy exception:** run `20261204_145026` predates this scheme and keeps its names (repo `gameotron-concepts`, board `Gameotron Konzepte 2026-12-04`, #11) — unchanged per user decision

## GDD requirements (per gdd_agent.md)

- Screen Inventory: **6+ screens** — Title (logo, Start, How to Play), Pause Menu (music toggle, SFX toggle, How to Play, back, resume), How to Play, Gameplay, Settings (music/SFX, Reset, Credits), Game Over/Victory
- Difficulty: beginner-friendly entry, linear curve, first success within 30s, Near-Miss Bonus (+50 pts), Zone-Bonus

## Data flow

Agents don't share state — orchestrator must explicitly pass file contents between phases.

| Agent | Produces | Consumes |
|-------|----------|----------|
| github_setup_agent | `github_setup_report.txt` | env `GITHUB_PAT` + `GITHUB_OWNER` + MCP reachability (`github`, `gh-projects`) |
| theme_agent | `theme.txt` | — |
| ideation_agent | `concepts.txt` | `theme.txt` |
| projects_agent | `projects_publish_report.txt` | `concepts.txt` + `concepts_with_review.txt` + `selected_concept.txt` |
| artifacts_agent | `artifacts_publish_report.txt` | `gdd.md` + `audio_direction.txt` + `visual_direction.txt` + `index.html` + `testcases.txt` + `buglist_*.txt` + `runtime_errors_*.txt` + `test_report_*.txt` (whichever exist in the run folder) |
| browsergame_expert | `concepts_with_review.txt` | `concepts.txt` |
| evaluation_agent | `selected_concept.txt` | `concepts.txt` + `concepts_with_review.txt` |
| gdd_agent | `gdd.md` | `selected_concept.txt` + `concepts.txt` + `concepts_with_review.txt` |
| audio_agent | `audio_direction.txt` | `gdd.md` |
| visual_agent | `visual_direction.txt` | `gdd.md` |
| code_agent | `index.html` | `gdd.md` + `audio_direction.txt` + `visual_direction.txt` |
| review_agent | `buglist_HHmmss.txt` | `index.html` |
| puppeteer_agent | `testcases.txt` (auto-generated complete test plan, regenerated each cycle), `runtime_errors_HHmmss.txt`, `test_report_HHmmss.txt` | `index.html` + `gdd.md` (spec = oracle for the GDD section of the plan; format/derivation rules in `puppeteer_agent.md`. No user-supplied test file exists — every test is documented as one plan line) |
| bugfix_agent | fixed `index.html` + appended buglist | `index.html` + `buglist_HHmmss.txt` |
| juice_agent | enhanced `index.html` + `juice_gaps.txt` + `juice_report.txt` (both pushed to the run's repo) + one GitHub issue per gap | `index.html` + `gdd.md` + `visual_direction.txt` + `audio_direction.txt` |
| deployment_agent | `build/index.html`, `description.txt`, `tags.txt`, `butler-log.txt` (all pushed to the run's repo) + one GitHub issue per action (created at agent start, In Progress → Done per action) | `index.html` |

## Agent-specific gotchas

- **github_setup_agent:** Runs FIRST (Phase 0) and is the only agent whose failure stops the whole pipeline. Checks: env `GITHUB_PAT` (report presence/length ONLY — never print/log/commit the value), env `GITHUB_OWNER`, MCP `github` (probe `get_me()`), MCP `gh-projects` (probe `gh_auth_status()` / `gh_project_list()`; "gh" = the `gh-projects` server from `opencode.jsonc`). Any failure → clear fix-instructions message + log `FAILED … — pipeline stopped` + no further agent executes. Retry only for transient MCP probes (env failures are not retryable).
- **theme_agent:** Must validate jam theme fetch. Source is gameotron.whiterabbitfactory.com, NOT itch.io directly
- **ideation_agent:** Output section specifies 20 concepts numbered 1-20 (consistent with orchestrator spec).
- **projects_agent:** Runs **after `evaluation_agent`** (needs `selected_concept.txt`). Consumes `concepts.txt` + `concepts_with_review.txt` + `selected_concept.txt`; publishes each concept as a draft issue titled `Konzept NN: …`, creates/fills six fields — `HOOK`, `TOUCH-FRIENDLINESS`, `THEME INTEGRATION` (NUMBER), `EXPERT NOTES` (TEXT) from `concepts_with_review.txt`, plus `TOTAL SCORE` and `RANK` (NUMBER) from the `selected_concept.txt` scoring table — then adds a final `Ausgewähltes Konzept:` draft — all three input files (`selected_concept.txt`, `concepts.txt`, `concepts_with_review.txt`) are committed to the run's repo (`gameotron-<RUN_ID>-<theme-slug>`, naming scheme below) and linked in that draft as attachments (GitHub has no issue-attachment API); afterwards the 19 losing `Konzept NN:` drafts are archived (`gh_project_item_archive`) and the winner's draft is converted to a real issue in the run's repo (`gh_project_draft_convert`) — the `Ausgewähltes Konzept:` draft stays a draft. Requires MCP servers `github` + `gh-projects` connected and env vars `GITHUB_PAT` (scopes `repo`, `project`) + `GITHUB_OWNER`. Draft issues, project create/list, fields and item edits all go through `gh-projects` (`gh_project_item_create`, `gh_project_create`, `gh_project_list`, `gh_project_field_list/create`, `gh_project_item_edit`) — the official GitHub MCP handles repo operations only. Never blocks the pipeline: on failure log a warning, write a partial `projects_publish_report.txt`, continue.
- **artifacts_agent:** The SECOND publishing agent (Phase 3–5, `projects_agent` keeps Phase 2). Runs four times — after `gdd_agent`, after `audio_agent`/`visual_agent`, after `code_agent`/`bugfix_agent`, and after each `review_agent` pass. Publishes whatever known artifacts exist in the run folder (idempotent: repo paths path-based, draft prefixes `GDD:`/`Audio Direction:`/`Visual Direction:` title-based): commits `gdd.md`, `audio_direction.txt`, `visual_direction.txt` (+ draft issue each), commits `index.html` + `testcases.txt` + `buglist_*.txt`/`runtime_errors_*.txt`/`test_report_*.txt` (push only), and after review opens ONE REAL severity-labeled issue per bug (`[CRITICAL]…[LOW]` prefix, `gh_label_ensure` + `gh_issue_create` + `gh_project_item_add` to the board; idempotent by issue title). Same repo/board/env/MCP requirements as `projects_agent` (repo `gameotron-<RUN_ID>-<theme-slug>`, board `Gameotron Konzepte <RUN_ID> · <Theme>` per the naming scheme below, `github` + `gh-projects`, `GITHUB_PAT`/`GITHUB_OWNER`). Never blocks the pipeline: on failure log a warning, write a partial `artifacts_publish_report.txt`, continue.
- **gdd_agent:** Screen Inventory must include 6+ screens with Pause Menu containing music/SFX toggles and How To Play button
- **review_agent:** Checks GDD compliance, game feel features (particles, screenshake, hit-stop), and all screens from Screen Inventory
- **puppeteer_agent:** Tests at exactly 3 viewports (1920×1080, 800×600, 375×667) — touch events on mobile, mouse on desktop. Generates `testcases.txt` itself at the start of each cycle (STANDARD section from its own checks, GDD section from `gdd.md`), executes every line, and reports 1:1 (PASS/FAIL/BLOCKED/SKIPPED + `executed n/total`)
- **bugfix_agent:** Must append fix summary to existing buglist, never rewrite `index.html` wholesale. Make minimal surgical changes. Board status tracking REQUIRED and strictly PER ISSUE, tied to actual work: set the matching issue's project Status field to **In Progress** (`gh_project_item_edit`, `single_select`) at the exact moment work on that issue begins, and to **Done** after that issue's fix is complete — NEVER batch-set issues upfront (untouched issues must stay `Todo`); resolve `projectId`, `fieldId` (Status) and the option IDs for "In Progress"/"Done" FRESH from `gh_project_list` + `gh_project_field_list` on THIS run's board (option IDs are board-specific — every run creates its own board, so hardcoding them is forbidden), match issues by exact title, status updates are non-blocking (warn + continue on failure).
- **juice_agent:** Must not break working code — additives only. Max 5 juice categories per run to avoid bloat. All juice must be togglable via `juiceEnabled` flag. Runs after bugfix loop is clean, before deployment. Phase 1 opens ONE REAL GitHub issue per juice gap (`[JUICE] <CATEGORY>: <feature>` title, `juice` label, added to board; idempotent by exact title via `gh_issue_list state=all`). Phase 2 tracks status STRICTLY PER ISSUE like bugfix_agent: **In Progress** at the moment implementation of that feature begins, **Done** after its implementation completes, unselected gaps stay `Todo` — never batch-set. Both `juice_gaps.txt` and `juice_report.txt` MUST be pushed to the repo (MCP `create_or_update_file`, `sha` on update).
- **deployment_agent:** Butler at `.\butler-windows-amd64\butler.exe`, target `username/project:html5`, API key from `$env:BUTLER_API_KEY`. Check auth with `butler status` before upload. User must confirm deployment before Butler runs. At agent start create ONE REAL GitHub issue per action (`[DEPLOY] <Action>` title, `deployment` label, added to board; idempotent by exact title) — status tracking STRICTLY PER ACTION like bugfix_agent: **In Progress** when work on that action begins, **Done** when it completes, never batch-set. All output files (`build/index.html`, `description.txt`, `tags.txt`, `butler-log.txt`) MUST be pushed to the repo (MCP `create_or_update_file`, `sha` on update).
- **Credentials (any agent):** itch.io credentials must come from `$ITCH_USERNAME` / `$ITCH_PASSWORD` (or `$BUTLER_API_KEY`) environment variables. Never hardcode credentials or store them in repository files.

## Phase 5 — Review/bugfix loop (detail)

After `code_agent` creates `index.html`:
1. `review_agent` AND `puppeteer_agent` run **simultaneously** (parallel)
   - review_agent: scans code → `buglist_HHmmss.txt`
   - puppeteer_agent: headless browser → `runtime_errors_HHmmss.txt`, `test_report_HHmmss.txt`
2. **IF** `[CRITICAL]`, `[HIGH]`, or `[MEDIUM]` found in EITHER file AND cycles < 3:
   - Pass combined buglist to `bugfix_agent`
   - `bugfix_agent` fixes bugs, appends `FIXED BUGS:` section to buglist, and tracks each fix on the board strictly per issue (Status **In Progress** at the moment work on that issue begins, **Done** after its fix; no batch pre-setting)
   - Return to step 1 for verification
3. **IF** only `[LOW]` or clean OR 3 cycles done → proceed to Phase 5.5 (juice_agent)

### Critical testing principle
**Never just check if state changed — always verify actual interaction mechanics worked:**
- Click coordinates calculated correctly for current viewport
- Button hit detection actually fired (not just screen changed)
- Works across all viewport sizes (desktop 1920×1080, desktop-small 800×600, mobile 375×667)
- **Every test must be documented**: puppeteer_agent writes each check as one explicit line in `testcases.txt` before running it, and `test_report_HHmmss.txt` maps every line 1:1 to its result — no test is performed that is not in the plan, and no plan line silently disappears from the report

## Deployment

- Butler CLI: `.\butler-windows-amd64\butler.exe` (override with `$BUTLER_PATH`)
- API key: `$env:BUTLER_API_KEY`
- Target: `username/project:html5`
- Upload command: `& ".\butler-windows-amd64\butler.exe" push build/ username/project:html5`
- Check auth with `butler status` before upload
- User must confirm deployment before Butler runs

## Logging

- Create folder at run start: `YYYYMMDD_HHMMSS/`
- Log file: `YYYYMMDD_HHMMSS.log` in that folder — new file each run (never append)
- Log every operation with `[HHmmss]` timestamps: phase transitions, agent execution, decisions, data passing, token usage, errors, game-specific results (theme, scores, review cycle, juice status, deployment result)

## Common mistakes

1. **Missing data passing:** Orchestrator must explicitly pass outputs between dependent tasks
2. **PowerShell `&&`:** Not supported — use `; cmd1; if ($?) { cmd2 }` for chaining
3. **Wrong output paths:** Folder and logfile use `YYYYMMDD_HHMMSS`; buglists use `HHmmss` suffix only
