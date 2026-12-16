# GAMEOTRON

**Turn ideas into playable browser game concepts.**

GAMEOTRON is a game development orchestrator that coordinates specialized AI agents to take a game idea from concept to playable prototype. Instead of generating random game ideas or incomplete code snippets, GAMEOTRON follows a structured pipeline that produces validated concepts, game design documentation, visual and audio direction, implementation, testing, bug fixing, polish, and deployment.

The primary goal is simple:

> Create ideas and turn them into playable concepts.

---

## Why GAMEOTRON?

Most game ideas never become playable.

GAMEOTRON solves this by orchestrating a complete game creation workflow that guides every project through ideation, design, implementation, testing, polish, and deployment.

Whether you start with a theme, a rough idea, or no idea at all, GAMEOTRON helps generate and refine concepts until they become a working browser game concept.

### Benefits

* Convert ideas into playable prototypes
* Generate 20 game concepts from a single theme
* Evaluate concepts for quality and feasibility
* Create complete Game Design Documents automatically
* Define visual and audio direction before development
* Generate browser-based games with touch and mouse support
* Run automated reviews and runtime testing
* Fix issues through iterative bug-fix cycles
* Add game feel polish: particles, screenshake, hit-stop, transitions, score popups
* Produce deployment-ready outputs

---

## What Users Can Do

### Discover New Game Ideas

Start with a theme and generate multiple game concepts tailored to that theme.

The theme is discovered automatically from the official theme page, or you can supply your own with a theme override (see **Usage**).

Examples of themes:

* Anything Goes
* Space Potato
* Cyber Pumpkin
* One Way Ticket

### Compare and Validate Concepts

GAMEOTRON doesn't stop at brainstorming.

Generated concepts are scored by an expert review on:

* HOOK: Does the concept grab attention immediately?
* TOUCH-FRIENDLINESS: Is it optimized for touch controls?
* THEME INTEGRATION: Does it use the theme meaningfully?

Each score runs 1-5, then `evaluation_agent` ranks all concepts with weighted scoring (HOOK 30%, TOUCH 25%, THEME 45%).

This helps users focus on concepts that can realistically become playable games.

### Create Complete Game Designs

Once a concept is selected, GAMEOTRON produces a comprehensive Game Design Document (GDD) that includes:

* Core gameplay loop
* Mechanics
* Progression systems
* User experience
* Technical requirements

### Define Art and Audio Direction

Before implementation begins, dedicated agents establish:

* Visual style
* Art direction
* User interface direction
* Sound design
* Music direction

This creates a clear creative vision for the project.

### Build Playable Browser Games

GAMEOTRON generates browser-based games as a single `index.html` file.

Features include:

* Mouse support
* Touch support
* Mobile-friendly controls
* Responsive canvas scaling
* Cross-device compatibility

### Automatically Review and Test

Every generated game goes through validation cycles that include:

* Static code review (`review_agent`)
* Runtime testing (`puppeteer_agent`, headless)
* Automated bug fixing (`bugfix_agent`)

Runtime testing is fully documented: `testcases.txt` is generated once at the
start of the first cycle (built-in checks as `STANDARD` section, everything the
GDD requires as `GDD` section; format in `puppeteer_agent.md`) and executed in
full in every cycle. The agent records one `PASS`/`FAIL`/`BLOCKED`/`SKIPPED`
result per line in `test_report_HHmmss.txt` and writes runtime errors to
`runtime_errors_HHmmss.txt`. For every `FAIL` case the headless harness captures
a failure screenshot `screenshot_<HHmmss>_<n>.png` in the same run (no extra
browser run; a failed capture never changes the verdict).

In GitHub mode the test plan and reports are pushed to the run's repository
(checkpoint C) and tracked on the project board: one issue per testcase (type
`Test`, or built-in `Task` with title prefix `Test - ` and label `test` when the
PAT cannot create native issue types) moves `In Progress` → `Done` (PASS/
SKIPPED) or `Todo` (FAIL/BLOCKED), and every failed test opens a `Bug`-typed
issue (`Bug: Test <n>: <steps>`, label `bug`, body linking the screenshot).
`bugfix_agent` fixes one bug at a time: sets its issue `In Progress`, then
commits `index.html` (`ghx commit index.html --message ...`) and sets the issue
`Done` immediately after the fix. In local mode the same files stay in
`gameotron_output/<RUN_ID>/` and no issues or commits are created.

The process repeats until major issues are resolved or review limits are reached.

### Prepare for Deployment

Once testing is complete, deployment assets and deliverables are prepared. The game can be uploaded to itch.io via the Butler CLI — the user always confirms before any upload runs.

---

## Workflow

GAMEOTRON follows an eight-step pipeline (Phase 0 preflight/setup in GitHub mode + Phases 1–7 with a polish pass in 5.5).
It runs in two modes, chosen by the entry agent:

| Entry agent | Mode | GitHub |
|---|---|---|
| `gameotron-github` | `MODE: github` | full pipeline: repo, project board, issues, commits, checkpoints |
| `gameotron` | `MODE: local` | **none**: no login, no `GITHUB_PAT`/`GITHUB_OWNER`, no API calls; everything stays in `gameotron_output/<RUN_ID>/` |

Both entry agents are thin role files that share one pipeline specification
(`.opencode/specs/gameotron-pipeline.md`); the orchestrator logs the mode at run
start. In local mode a `mode.txt` marker in the run folder makes `ghx` refuse
every GitHub-touching command (`local mode — skipped`, exit 0, no API call).

### Phase 0: Preflight

* **GitHub mode only** — skipped completely in local mode
* `github_setup_agent` verifies `GITHUB_PAT` / `GITHUB_OWNER` and GitHub API (REST + GraphQL) reachability with live read-only probes
* Any failure stops the whole pipeline with fix instructions — nothing runs on a broken setup
* Setup steps: see **Getting Started → 3. Configure GitHub credentials**

### Phase 1: Discovery

* Fetch the theme from the official theme page (`gameotron.whiterabbitfactory.com`)
* Validate with up to 3 consistent fetches
* Or skip discovery entirely with a theme override (see **Theme discovery** below)

### Phase 2: Ideation

* Generate 20 game concepts
* Expert review (HOOK / TOUCH / THEME, each 1-5)
* Weighted evaluation (HOOK 30%, TOUCH 25%, THEME 45%) selects the best concept
* **Optional user approval gate** — off by default; add `approval_override` to
  your request if you want to pick the concept yourself (see **Usage**)

### Phase 3: Design

* Create Game Design Document, including a Screen Inventory of 6+ screens (Title, Pause Menu with music/SFX toggles, How to Play, Gameplay, Settings, Game Over/Victory)

### Phase 4: Concept Development

* Define audio direction (`audio_direction.txt`)
* Define visual direction (`visual_direction.txt`)
* Write the early `description.txt` scaffold from the GDD + selected concept + theme

### Phase 5: Implementation

* Generate playable browser game
* Review code (`review_agent`) and run automated testing (`puppeteer_agent`) in parallel; FAIL cases get failure screenshots
* Fix issues one bug/testcase issue at a time (GitHub mode: `In Progress` → fix → `ghx commit index.html` → `Done`)
* Loop until no CRITICAL/HIGH/MEDIUM issues remain or 3 cycles are reached

### Phase 5.5: Polish

* Add juice: particles, screenshake, hit-stop, screen transitions, score popups
* All juice is togglable and must not break working code

### Phase 6: Deployment

* Prepare release artifacts (`build/index.html`, refreshed `description.txt`, `tags.txt`, `butler-log.txt`) — always, in both modes
* GitHub mode only: push artifacts to the game repo + sync README.md (`ghx deploy push`)
* Butler upload to itch.io is **disabled by default** — a hint is printed after deployment: `Butler upload is ready. Set BUTLER_API_KEY and run manually, or confirm to run now.` (GitHub mode: the `[DEPLOY]` action issue is created but stays `Todo`; local mode has no issue.)
* Only runs Butler push if the user explicitly confirms in the current session

### Phase 7: Wrap-up

* `ghx costs` writes `costs.txt` with requests, billed context, token usage,
  estimated cost and the GitHub share of the run (from the OpenCode session DB;
  offline, works in both modes)

---

## Documentation

Setup steps live inline in **Getting Started** below. Technical references:

| Document | Contents |
|---|---|
| [`.opencode/specs/gameotron-pipeline.md`](.opencode/specs/gameotron-pipeline.md) | Shared pipeline specification for both modes (Phases 0–7, retry policy, data flow, logging) |
| [`.opencode/agents/`](.opencode/agents/) | Entry agents (`gameotron.md` local, `gameotron-github.md` GitHub) and per-agent specs |
| [`.opencode/lib/github-api/README.md`](.opencode/lib/github-api/README.md) | `ghx` CLI, op reference, test/bug issue tracking, local-mode guard |
| [`AGENTS.md`](AGENTS.md) | Repository overview for contributors and agents |

Note: the boards and draft issues created by the agents use German title
prefixes (`Konzept NN:`, `Ausgewähltes Konzept:`, `Gameotron Konzepte …`,
`Quelle: … · Status: Published`). These prefixes are **idempotency markers** —
existing boards depend on them, so they are intentionally left in German.

---

## Getting Started

Follow these steps to set up and run GAMEOTRON in OpenCode:

### 1. Prerequisites

| Requirement | Needed for |
|---|---|
| **OpenCode V2** | running the agents (V2 config schema + agent frontmatter) |
| **Node.js 18+** (20 LTS recommended) | `ghx`, the shared GitHub API client (`.opencode/lib/github-api`) and Puppeteer |
| **Git** | cloning this repository |
| **GitHub account + classic PAT** (`repo`, `project` scopes) | GitHub mode (`gameotron-github`) only: Phase 0 preflight and all publishing phases — not needed for local mode (`gameotron`) |
| Puppeteer / Chromium *(optional)* | Phase 5 runtime testing — else testing is skipped |
| Butler CLI *(optional)* | Phase 6 deployment — else upload is skipped |

The documented commands assume **Windows + PowerShell** (macOS/Linux: use
`export VAR=...` instead of `[Environment]::SetEnvironmentVariable`). PowerShell
does not support `&&` — chain with `; cmd1; if ($?) { cmd2 }`.

### 2. Clone the Repository

```powershell
git clone https://github.com/gameotron/gameotron.git
cd gameotron
```

### 3. Configure GitHub credentials (GitHub mode only)

Local mode (`gameotron`) needs no GitHub account, token or build — skip to
step 4.

1. `GITHUB_OWNER` is your GitHub login (the `<login>` in
   `https://github.com/<login>`).
2. Create a **classic** Personal Access Token: GitHub → **Settings** →
   **Developer settings** → **Personal access tokens** → **Tokens (classic)** →
   **Generate new token (classic)**. Scopes: `repo` and `project` only
   (fine-grained tokens do not reliably support the Projects v2 draft-issue
   mutations). Copy the token (`ghp_…`), shown once.
3. Store both as **user** environment variables (never in the repo, a file or
   chat):

   ```powershell
   [Environment]::SetEnvironmentVariable('GITHUB_PAT', '<YOUR_TOKEN>', 'User')
   [Environment]::SetEnvironmentVariable('GITHUB_OWNER', '<YOUR_LOGIN>', 'User')
   ```

   macOS/Linux: add `export GITHUB_PAT=...` and `export GITHUB_OWNER=...` to
   `~/.zshrc` or `~/.bashrc`.
4. Build the shared API client (`dist/` is committed; rebuild after source
   changes):

   ```powershell
   cd .opencode/lib/github-api
   npm install
   npm run build
   ```

5. Open a **new** terminal / restart OpenCode so the environment variables are
   visible, then verify them (`$env:GITHUB_PAT`, `$env:GITHUB_OWNER`). Phase 0
   runs the same preflight checks on every GitHub-mode run and stops with fix
   instructions on any failure.

### 4. Optional tooling: Puppeteer & Butler

**Puppeteer (Phase 5 runtime testing)** — install it in a separate tooling
directory outside the repo (this repository ignores `package.json` /
`node_modules`):

```powershell
$dir = "$env:USERPROFILE\.opencode\tools\puppeteer"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Set-Location $dir
npm init -y
npm install puppeteer
node -e "require('puppeteer').launch({headless:true}).then(async b=>{console.log('OK', await b.version());await b.close();})"
```

If Chrome or Edge is already installed, Puppeteer can launch that browser via
`executablePath` instead of downloading Chrome for Testing. Tests default to
the desktop viewport (1920×1080 and 800×600); tablet/mobile run only when
explicitly requested at run start.

**Butler (Phase 6 itch.io upload)** — download the Butler binary for your
platform from <https://itch.io/docs/butler/>, extract it to the workspace root
(e.g. `butler-windows-amd64/butler.exe`, kept untracked) or set `BUTLER_PATH`.
Create an itch.io API key (Settings → API keys → enable *Upload*) and store it:

```powershell
[Environment]::SetEnvironmentVariable('BUTLER_API_KEY', '<YOUR_KEY>', 'User')
& ".\butler-windows-amd64\butler.exe" status
```

Butler upload is disabled by default and always requires explicit confirmation
in the current session.

### 5. Add the Project to OpenCode

1. Open the **OpenCode** application.
2. On the start page, **Add Project**.
3. Select the root folder of the clone.

### 6. Open the Session

1. Select the newly added gameotron project from your list.
2. Click on **New Session** to initialize the environment.

### 7. Run GAMEOTRON

1. Inside the session, choose any capable AI model (no particular provider is required).
2. In the chat/input prompt, type the following command to activate the orchestrator
   (`gameotron-github` for GitHub mode, `gameotron` for local mode):

   ```text
   use @gameotron-github
   ```

   for more information see section **Usage**. Runs write to
   `gameotron_output/<YYYYMMDD_HHMMSS>/` with a matching log file.

### 8. Troubleshooting

| Symptom | Fix |
|---|---|
| Phase 0 reports `GITHUB_PAT` / `GITHUB_OWNER` missing | Set the user environment variables (step 3) and restart OpenCode |
| 401 / 403 on repositories or projects | Token expired or scope missing → recreate the classic PAT with `repo` + `project` |
| `ghx` prints `local mode — skipped (no GitHub call)` | The run folder contains `mode.txt` = `local` (local-mode guard). Use `gameotron-github` (without that marker) for GitHub runs |
| Puppeteer cannot launch a browser | Install Puppeteer/Chromium as in step 4, or point Puppeteer at an existing Chrome/Edge via `executablePath` |
| `butler: command not found` | Extract Butler into the workspace root or set `BUTLER_PATH`; on Windows run `Unblock-File .\butler-windows-amd64\butler.exe` |
| Butler 401 / auth error | Regenerate the itch.io API key, update `BUTLER_API_KEY`, restart OpenCode |

---

## Usage

```text
Use gameotron-github                                     # full pipeline WITH GitHub
Use gameotron-github with theme: Space Potato
Use gameotron-github with full controls
Use gameotron-github with theme: Cyber Pumpkin with full controls
Use gameotron-github with approval_override
Use gameotron                                            # LOCAL only — no GitHub login/API calls
Use gameotron with theme: Space Potato
Create game with theme: One Way Ticket
```

* **Modes:** `gameotron-github` publishes to GitHub (repo, board, issues, commits,
  checkpoints). `gameotron` runs the same pipeline without any GitHub contact —
  no preflight, no credentials, no API calls; all artifacts (including
  `testcases.txt`, `test_report_*.txt`, `buglist_*.txt`, failure screenshots,
  `build/index.html`, `description.txt`, `tags.txt`, `costs.txt`) stay in
  `gameotron_output/<RUN_ID>/`.
* **Planned:** `gameotron-jira` (Jira Cloud instead of GitHub) is not implemented
  yet; the placeholder entry agent only reports that and points to
  [`konzept_gameotron-jira.txt`](konzept_gameotron-jira.txt) (concept + plan).

* **Theme override** — syntax `"with theme: X"`, `"theme: X"`, or
  `"Create game with theme: X"`: skips theme discovery and passes the theme
  directly to ideation.
* **`approval_override`** — the only way to enable the user approval gate.
  Default is **no approval**: `evaluation_agent` selects the winning concept
  automatically. With `approval_override` the pipeline stops after the expert
  review and asks you which concept should be implemented.

---

## Theme discovery

By default Phase 1 fetches the jam theme from

```text
http://gameotron.whiterabbitfactory.com/theme.html
```

* **Extraction rule:** take the text after `The THEME is:` up to the end of that line, trimmed.
* **Validation:** fetched up to 3 times; all parses must be non-empty and
  identical, otherwise the pipeline asks you for a theme override.
* **Availability:** this is a plain-HTTP third-party page that this project does
  not control. If it is unreachable or the format changed, use the **theme
  override** shown in **Usage** — that is a fully supported workflow and skips
  the network fetch entirely.

---

## Browser Game Requirements

All generated games are designed for modern browsers and include:

### Technical Constraints

* Single `index.html` — all HTML, CSS, and JavaScript embedded
* Vanilla JavaScript only — no frameworks, no external libraries

### Mobile Support

* Touch controls
* Finger-sized touch targets
* Responsive layouts
* Viewport optimization

### Desktop Support

* Mouse controls
* Drag-and-drop interactions
* Click-based gameplay

### Optional Controls

* WASD
* Arrow Keys
* Space Bar

### Screen Inventory

Every game implements at least 6 screens:

* Title Screen (logo, Start, How to Play)
* Pause Menu (music toggle, SFX toggle, How to Play, back, resume)
* How to Play
* Gameplay
* Settings (music/SFX, Reset, Credits)
* Game Over / Victory

---

## Output

GAMEOTRON produces (all inside `gameotron_output/<RUN_ID>/`; GitHub mode also
pushes the artifacts to the run repository and project board at checkpoints):

* `theme.txt` — discovered or overridden theme
* Game concepts (`concepts.txt`)
* Expert review (`concepts_with_review.txt`)
* `selected_concept.txt` — weighted evaluation result
* Game Design Document (`gdd.md`)
* Visual direction (`visual_direction.txt`)
* Audio direction (`audio_direction.txt`)
* Game description (`description.txt`, scaffold in Phase 4, verified at deployment)
* Playable browser game (`index.html`)
* Static review reports (`buglist_HHmmss.txt`, `review_cases.txt`, `review_probe_summary.json`)
* Test plan and runtime reports (`testcases.txt`, `test_report_HHmmss.txt`, `runtime_errors_HHmmss.txt`, `harness_summary_<label>.txt`, `test_failures.json`)
* Failure screenshots (`screenshot_<HHmmss>_<n>.png`, one per FAIL case)
* Juice reports (`juice_gaps.txt`, `juice_gaps.json`, `juice_report.txt`)
* Deployment assets (`build/index.html`, `tags.txt`, `butler-log.txt`)
* Run cost report (`costs.txt`)
* Process log (`YYYYMMDD_HHMMSS.log`; local mode additionally `mode.txt`)

---

## Core Philosophy

**Ideas are cheap. Playable concepts create value.**

GAMEOTRON focuses on transforming ideas and concepts into playable experiences through a structured, repeatable, and testable development pipeline.

---

## License

This project is licensed under the PolyForm Noncommercial License 1.0.0 — see [LICENSE.md](LICENSE.md) for details.

---

## Lessons learned

Incidents from real runs are recorded here directly: in run `20261205_060731` a
one-off, never-reproduced anomaly made several run-folder files temporarily
vanish mid-run; everything was recovered byte-identical from the GitHub mirror
— one reason GitHub mode commits artifacts at every checkpoint.