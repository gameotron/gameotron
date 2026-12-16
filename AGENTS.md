# AGENTS.md

## Repo purpose

OpenCode agent workspace for Gameotron game jam. No source code — only agent `.md` files in `.opencode/agents/`. Each run produces a single-file `index.html` browser game deployed to itch.io via Butler.

## Architecture

```
.opencode/agents/
├── gameotron.md            ← Orchestrator, LOCAL mode (primary): NO GitHub, everything stays in gameotron_output/<RUN_ID>/
├── gameotron-github.md     ← Orchestrator, GITHUB mode (primary): repo, board, issues, commits, checkpoints
├── gameotron-jira.md       ← PLANNED placeholder (primary): only reports "not implemented" and points to konzept_gameotron-jira.txt
├── github_setup_agent.md   ← Preflight: env vars GITHUB_PAT/GITHUB_OWNER + API reachability (gates the pipeline; GitHub mode only)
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

```
.opencode/specs/
└── gameotron-pipeline.md   ← shared pipeline specification for BOTH primary agents (phases tagged [both] / [github] / [local])
```

The two primary entry agents are thin role files that read
`.opencode/specs/gameotron-pipeline.md` once at run start. Mode is chosen by the
agent name: `gameotron` = local (no GitHub login, no API calls; writes
`mode.txt` = `local` into the run folder, which makes `ghx` skip every
GitHub-touching command), `gameotron-github` = full GitHub pipeline. Subagent
task prompts always start with `MODE: local` or `MODE: github`.

```
.opencode/lib/
└── github-api/              ← GitHub publication plane (Octokit.js + GraphQL)
    ├── ghx.mjs              ← the ONLY GitHub interface for agents (CLI)
    ├── src/
    │   ├── client.ts        ← Authenticated client factory
    │   ├── repos.ts         ← Repository operations (REST)
    │   ├── projects.ts      ← Projects v2 operations (GraphQL)
    │   ├── issues.ts        ← Issue operations (REST)
    │   ├── auth.ts          ← Auth verification & preflight
    │   ├── publisher.ts     ← Deterministic queue engine (idempotent ops)
    │   ├── phase.ts         ← Run-folder parsing + queue builders
    │   ├── costs.ts         ← Run cost report from the OpenCode session DB
    │   └── types.ts         ← Shared TypeScript types
    ├── test/                ← node:test suite for the pure helpers
    └── dist/                ← Compiled output (committed)
```

- **Execution model (efficiency round, top5 measures)** — only four phases still spawn subagents: `code_agent`, `review_agent`, `puppeteer_agent`, `bugfix_agent` (bugfix max. 10 bugs per invocation). Preflight, theme, ideation, expert review, evaluation, publishing (projects/artifacts), audio, visual, juice and deployment run **inline in the orchestrator** following the respective `.opencode/agents/<name>.md` as spec book; artifact publishing happens only at checkpoints A–E (plus one `ghx commit index.html` per completed bugfix, see `.opencode/specs/gameotron-pipeline.md`), and data is handed over as file paths + short summaries (never pasted contents). Full rationale with measurements: `top5_massnahmen.txt` (kept outside the repo)
- **GitHub boundary (V1+V3)** — `opencode.jsonc` no longer registers MCP servers. ALL GitHub operations go through one CLI: `node .opencode/lib/github-api/ghx.mjs <command> --run <runDir>`. Agents never import `@octokit/*` or the shared client and never call the API inline. Content phases only write local files (+ `juice_gaps.json`); the publisher resolves every ID, batches the calls, is idempotent and writes `publish_summary_<label>.json` plus the phase report. The declarative op queue (`{ "ops": [...] }`) is the escape hatch (`ghx run --queue <file>`), e.g. for one-off commits. At the end of every run `ghx costs` writes `costs.txt` (requests, context, tokens, estimated cost, GitHub share) from the OpenCode session DB. Command/op reference: `.opencode/lib/github-api/README.md`
- **No `opencode.json` for agents** — agents are invoked by name by the orchestrator, not auto-registered. `opencode.jsonc` in the repo root is minimal (no MCP config, no secrets).
- **Node.js for the publisher** — `.opencode/.gitignore` blocks `node_modules`, `package.json`, `package-lock.json`, `bun.lock` in the repo root. Node.js is a build-time prerequisite for the publisher (`.opencode/lib/github-api`, `tsc`) and a runtime prerequisite for `ghx` and Puppeteer — see `.opencode/lib/github-api/README.md`
- **`trijam_gamedev.md` is a legacy orchestrator** removed from the repo (no longer registered as an agent). Use `gameotron` (local) or `gameotron-github` (GitHub) as primary. Individual `.opencode/agents/*.md` files are authoritative.

## Usage

```
Use gameotron-github                 # full pipeline with GitHub (repo, board, issues, commits)
Use gameotron-github with theme: Space Potato
Use gameotron                        # LOCAL only — no GitHub login, no API calls
Use gameotron with theme: Space Potato
Use gameotron with full controls
Use gameotron-github with theme: Cyber Pumpkin with full controls
Create game with theme: One Way Ticket
Use gameotron-github with approval_override
```

`approval_override` is the only way to enable the optional user approval gate
(default is NO approval — see "Pipeline order"). Extra request options (theme
override, full controls, viewports, approval_override) work the same in both
modes.

## Pipeline order (never deviate)

The table describes `MODE: github` (`gameotron-github`). In `MODE: local`
(`gameotron`) every GitHub step is skipped: no preflight/repo/board, no
publishing/issues/commits/checkpoints (Phase 0 writes `mode.txt` = `local`, the
run is logged with `MODE: local`), all artifacts stay in
`gameotron_output/<RUN_ID>/`, and Phase 6 only prepares the deployment files
(`build/index.html`, verified `description.txt`, `tags.txt`, `butler-log.txt`)
locally. Exact per-phase rules: `.opencode/specs/gameotron-pipeline.md`.

| Phase | Tasks | Notes |
|-------|-------|-------|
| 0. Preflight | `github_setup_agent` | `ghx preflight` verifies env `GITHUB_PAT`/`GITHUB_OWNER` + GitHub API (REST + GraphQL) reachability. On failure: message + **STOP the whole pipeline** (blocks every later phase until fixed) |
| 1. Discovery | `theme_agent` | Get Gameotron theme (or use theme override) |
| 2. Ideation | `ideation_agent` → `browsergame_expert` review → (optional user approval) → `evaluation_agent` → `projects_agent` | Expert scores HOOK/TOUCH/THEME (1-5); evaluation uses weighted scoring (HOOK 30%, TOUCH 25%, THEME 45%). **User approval is OPTIONAL:** default is NO approval — only when the request contains `approval_override` the user picks the concept before evaluation runs. `projects_agent` runs **after** evaluation: `ghx publish concepts` creates the draft issues, fills the expert-score fields, adds the `selected_concept.txt` draft and commits the input files (additive, skip on failure) |
| 3. Design | `gdd_agent` → checkpoint A | Game Design Document; `ghx board begin` sets the `GDD:` issue `In Progress` before writing and `ghx board finish` sets it `Done` after `gdd.md`; checkpoint A commits `gdd.md` + fills the pre-created `GDD:` draft (additive) |
| 4. Concept Art | `audio_agent` + `visual_agent` → checkpoint A | `ghx board begin` sets each direction issue `In Progress` when its work starts and `ghx board finish` sets it `Done` when the file is written; checkpoint A commits both direction files + one draft issue each (additive; the pre-created drafts are reused). After checkpoint A: **inline description scaffold** writes `description.txt` from `gdd.md` + `selected_concept.txt` + `theme.txt` (board issue `Game Description: <title>`), so deployment only verifies/refreshes it |
| 5. Implementation & Review Loop | `code_agent` → checkpoint B → [`review_agent` + `puppeteer_agent` → checkpoint C → `bugfix_agent` → checkpoint D] × N | Max 3 cycles; stop when no CRITICAL/HIGH/MEDIUM remain. Checkpoint B/D push `index.html`, checkpoint C commits the review/test files + opens one real severity-labeled issue per bug and one `Bug`-typed issue per FAILED test (`Bug: Test <n>: <steps>`, `test_failures.json`; additive). Testcase issues are created by the test agents (`ghx tests issues`, issue type `Test`, or `Task` + title prefix `Test - ` + label `test` without PAT scope) and tracked `In Progress` → `Done`/`Todo` via `ghx tests status`. `bugfix_agent` works one Bug issue at a time: `In Progress` when the fix starts, then `ghx commit index.html --message "Fix <issue title>"` and `Done` immediately when it is finished |
| 5.5 Polish | `juice_agent` | Particles, screenshake, hit-stop, transitions, popups — surgical additions only; `ghx juice plan` opens the gap issues, checkpoint E pushes the juiced `index.html` |
| 6. Deployment | `deployment_agent` | `ghx deploy issues` opens action issues, `ghx deploy push` commits artifacts + syncs README; Butler upload is **disabled by default** (issue stays `Todo`); only runs on explicit user confirmation in current session |
| 7. Wrap-up | — | `ghx costs` writes `costs.txt` (requests, context, tokens, estimated cost, GitHub share) from the OpenCode session DB; run it even when phases failed |

Execute **one agent task at a time** (exception: `review_agent` + `puppeteer_agent` run in parallel). Most tasks execute **inline in the orchestrator** — only `code_agent`, `review_agent`, `puppeteer_agent`, `bugfix_agent` (≤ 10 bugs per call) are spawned as subagents; artifact publishing happens only at checkpoints A–E (`.opencode/specs/gameotron-pipeline.md`), except one `ghx commit index.html` per completed bugfix followed by that issue's `Done`. The user approval gate after concept review is **optional**: it only runs when the request contains `approval_override` (default = no approval).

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

## Operational detail lives elsewhere

- Retry policy, data flow, theme discovery/override, logging and common pitfalls: `.opencode/specs/gameotron-pipeline.md` (shared orchestrator specification)
- Per-agent rules and gotchas: the respective `.opencode/agents/<agent>.md` file — each agent file is authoritative for its own behavior
- Run naming scheme (repo/board): `projects_agent.md` → „Run naming scheme"
- GitHub publisher / CLI: `.opencode/lib/github-api/` — `ghx.mjs` + deterministic queue engine

## Safety

- **Credentials (any agent):** itch.io credentials must come from `$ITCH_USERNAME` / `$ITCH_PASSWORD` (or `$BUTLER_API_KEY`) environment variables. Never hardcode credentials or store them in repository files.
- **GitHub credentials:** `GITHUB_PAT` and `GITHUB_OWNER` must come from environment variables only. Never hardcode or commit them.