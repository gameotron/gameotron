# AGENTS.md

## Repo purpose

OpenCode agent workspace for Gameotron game jam. No source code — only agent `.md` files in `.opencode/agents/`. Each run produces a single-file `index.html` browser game deployed to itch.io via Butler.

## Architecture

```
.opencode/agents/
├── gameotron.md      ← Orchestrator (primary, outputs to timestamped/)
├── github_setup_agent.md   ← Preflight: env vars GITHUB_PAT/GITHUB_OWNER + API reachability (gates the pipeline)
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
.opencode/lib/
└── github-api/              ← Shared GitHub API client (Octokit.js + GraphQL)
    ├── src/
    │   ├── client.ts        ← Authenticated client factory
    │   ├── repos.ts         ← Repository operations (REST)
    │   ├── projects.ts      ← Projects v2 operations (GraphQL)
    │   ├── issues.ts        ← Issue operations (REST)
    │   ├── auth.ts          ← Auth verification & preflight
    │   └── types.ts         ← Shared TypeScript types
    └── dist/                ← Compiled output (gitignored)
```

- **Execution model (efficiency round, top5 measures)** — only four phases still spawn subagents: `code_agent`, `review_agent`, `puppeteer_agent`, `bugfix_agent` (bugfix max. 10 bugs per invocation). Preflight, theme, ideation, expert review, evaluation, publishing (projects/artifacts), audio, visual, juice and deployment run **inline in the orchestrator** following the respective `.opencode/agents/<name>.md` as spec book; publishing happens only at checkpoints A–E (see `gameotron.md`), all repetitive API work is batched into single `execute` calls, and data is handed over as file paths + short summaries (never pasted contents). Full rationale with measurements: `top5_massnahmen.txt` (kept outside the repo)
- **Direct GitHub API access** — `opencode.jsonc` no longer registers MCP servers. All GitHub operations use the shared Octokit.js client in `.opencode/lib/github-api` (REST for repos, GraphQL for Projects v2). Agents import the client directly — no MCP tool permissions needed. The orchestrator and inline phases import from the shared library; subagents receive file paths and use the same library.
- **No `opencode.json` for agents** — agents are invoked by name by the orchestrator, not auto-registered. `opencode.jsonc` in the repo root is minimal (no MCP config, no secrets).
- **Node.js for API client build** — `.opencode/.gitignore` blocks `node_modules`, `package.json`, `package-lock.json`, `bun.lock` in the repo root. Node.js is a build-time prerequisite for the shared API client (`.opencode/lib/github-api`) and a runtime prerequisite for Puppeteer — see `docs/setup.md`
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
| 0. Preflight | `github_setup_agent` | Verifies env `GITHUB_PAT`/`GITHUB_OWNER` + GitHub API (REST + GraphQL) reachability. On failure: message + **STOP the whole pipeline** (blocks every later phase until fixed) |
| 1. Discovery | `theme_agent` | Get Gameotron theme (or use theme override) |
| 2. Ideation | `ideation_agent` → `browsergame_expert` review → (optional user approval) → `evaluation_agent` → `projects_agent` | Expert scores HOOK/TOUCH/THEME (1-5); evaluation uses weighted scoring (HOOK 30%, TOUCH 25%, THEME 45%). **User approval is OPTIONAL:** default is NO approval — only when the request contains `approval_override` the user picks the concept before evaluation runs. `projects_agent` runs **after** evaluation: publishes `concepts.txt` as draft issues, fills the expert-score fields from `concepts_with_review.txt`, adds the `selected_concept.txt` draft (additive, skip on failure) |
| 3. Design | `gdd_agent` → `artifacts_agent` | Game Design Document; then `artifacts_agent` commits `gdd.md` + adds a `GDD:` draft issue (additive) |
| 4. Concept Art | `audio_agent` + `visual_agent` → `artifacts_agent` | **Parallel execution**; then `artifacts_agent` commits both direction files + one draft issue each (additive) |
| 5. Implementation & Review Loop | `code_agent` → `artifacts_agent` → [`review_agent` + `puppeteer_agent` → `artifacts_agent` → `bugfix_agent` → `artifacts_agent`] × N | Max 3 cycles; stop when no CRITICAL/HIGH/MEDIUM remain. `artifacts_agent` pushes `index.html` after `code_agent`/`bugfix_agent`, and after each review pass commits the review/test files + opens one real severity-labeled issue per bug (additive) |
| 5.5 Polish | `juice_agent` | Particles, screenshake, hit-stop, transitions, popups — surgical additions only |
| 6. Deployment | `deployment_agent` | Butler upload; user confirms first |

Execute **one agent task at a time** (exception: `review_agent` + `puppeteer_agent` run in parallel). Most tasks execute **inline in the orchestrator** — only `code_agent`, `review_agent`, `puppeteer_agent`, `bugfix_agent` (≤ 10 bugs per call) are spawned as subagents; publishing happens only at checkpoints A–E (`gameotron.md`). The user approval gate after concept review is **optional**: it only runs when the request contains `approval_override` (default = no approval).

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

- Retry policy, data flow, theme discovery/override, logging and common pitfalls: `.opencode/agents/gameotron.md` (orchestrator document)
- Per-agent rules and gotchas: the respective `.opencode/agents/<agent>.md` file — each agent file is authoritative for its own behavior
- Run naming scheme (repo/board): `projects_agent.md` → „Run naming scheme"
- GitHub API client: `.opencode/lib/github-api/` — shared Octokit.js client

## Safety

- **Credentials (any agent):** itch.io credentials must come from `$ITCH_USERNAME` / `$ITCH_PASSWORD` (or `$BUTLER_API_KEY`) environment variables. Never hardcode credentials or store them in repository files.
- **GitHub credentials:** `GITHUB_PAT` and `GITHUB_OWNER` must come from environment variables only. Never hardcode or commit them.