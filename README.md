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

* Static code review
* Runtime testing
* Automated bug fixing

Testing is fully documented: before each test pass the test agent generates
`testcases.txt` — the complete test plan (built-in checks as `STANDARD` section,
everything the GDD requires as `GDD` section) — executes every line, and records
a PASS/FAIL/BLOCKED result per line in the test report. The plan and the report
are pushed to the run's repository, so the full test coverage of a run is
always inspectable. Format details: `puppeteer_agent.md`.

The process repeats until major issues are resolved or review limits are reached.

### Prepare for Deployment

Once testing is complete, deployment assets and deliverables are prepared. The game can be uploaded to itch.io via the Butler CLI — the user always confirms before any upload runs.

---

## Workflow

GAMEOTRON follows an eight-step pipeline (Phase 0 preflight + Phases 1–7 with a polish pass in 5.5).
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
* Setup guide: **[docs/setup-github.md](docs/setup-github.md)**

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

* Define visual direction
* Define audio direction
* (Both agents run in parallel)

### Phase 5: Implementation

* Generate playable browser game
* Review code
* Run automated testing
* Fix issues
* Loop until no CRITICAL/HIGH/MEDIUM issues remain or 3 cycles are reached

### Phase 5.5: Polish

* Add juice: particles, screenshake, hit-stop, screen transitions, score popups
* All juice is togglable and must not break working code

### Phase 6: Deployment

* Prepare release artifacts (`build/index.html`, `description.txt`, `tags.txt`, `butler-log.txt`) — always, in both modes
* GitHub mode only: push artifacts to the game repo + sync README.md (`ghx deploy push`)
* Butler upload to itch.io is **disabled by default** — the action issue is created but stays `Todo`. A hint is printed after deployment: `Butler upload is ready. Set BUTLER_API_KEY and run manually, or confirm to run now.`
* Only runs Butler push if the user explicitly confirms in the current session

### Phase 7: Wrap-up

* `ghx costs` writes `costs.txt` with requests, billed context, token usage,
  estimated cost and the GitHub share of the run (from the OpenCode session DB)

---

## Documentation

All setup details live in separate files under [`docs/`](docs/):

| Guide | Contents |
|---|---|
| [docs/setup.md](docs/setup.md) | **Start here** — prerequisites (OpenCode V2, Node.js, Git), install, first run, troubleshooting |
| [docs/setup-github.md](docs/setup-github.md) | `GITHUB_PAT` + `GITHUB_OWNER`, build API client, error table |
| [docs/setup-testing.md](docs/setup-testing.md) | Puppeteer / headless Chromium for Phase 5 |
| [docs/setup-deployment.md](docs/setup-deployment.md) | Butler CLI, itch.io API key, custom `BUTLER_PATH` |
| [docs/legacy/](docs/legacy/) | the superseded `trijam_gamedev` orchestrator (reference only) |
| [docs/de/](docs/de/) | original German versions of the setup guide and the GitHub Projects specification |

Documentation language: **English** for everything you need to run the system.
The original German documents are kept unchanged for reference under `docs/de/`.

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
| **Node.js 20+** | building the shared GitHub API client (`.opencode/lib/github-api`) and Puppeteer |
| **Git** | cloning this repository |
| **GitHub account + classic PAT** (`repo`, `project` scopes) | GitHub mode (`gameotron-github`) only: Phase 0 preflight and all publishing phases — not needed for local mode (`gameotron`) |
| Puppeteer / Chromium *(optional)* | Phase 5 runtime testing — else testing is skipped |
| Butler CLI *(optional)* | Phase 6 deployment — else upload is skipped |

Details: **[docs/setup.md](docs/setup.md)**

### 2. Clone the Repository

```powershell
git clone https://github.com/gameotron/gameotron.git
cd gameotron
```

### 3. Configure GitHub credentials

Follow **[docs/setup-github.md](docs/setup-github.md)** — set `GITHUB_PAT` and
`GITHUB_OWNER`, build the shared API client (`npm run build` in `.opencode/lib/github-api`). GitHub mode fails Phase 0 without this; local mode (`gameotron`) needs none of it.

### 4. Add the Project to OpenCode

1. Open the **OpenCode** application.
2. On the start page, **Add Project**.
3. Select the root folder of the clone.

### 5. Open the Session

1. Select the newly added gameotron project from your list.
2. Click on **New Session** to initialize the environment.

### 6. Run GAMEOTRON

1. Inside the session, choose any capable AI model (no particular provider is required).
2. In the chat/input prompt, type the following command to activate the orchestrator
   (`gameotron-github` for GitHub mode, `gameotron` for local mode):

   ```text
   use @gameotron-github
   ```

   for more information see section **Usage**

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

GAMEOTRON produces:

* `theme.txt` — discovered or overridden theme
* Game concepts (`concepts.txt`)
* Expert review (`concepts_with_review.txt`)
* `selected_concept.txt` — weighted evaluation result
* Game Design Documents (`gdd.md`)
* Visual direction documents
* Audio direction documents
* Playable browser game (`index.html`)
* Review reports (`buglist_HHmmss.txt`)
* Testing reports (`test_report_HHmmss.txt`, `runtime_errors_HHmmss.txt`)
* Juice reports (`juice_report.txt`)
* Deployment assets
* Process logs (timestamped)

---

## Core Philosophy

**Ideas are cheap. Playable concepts create value.**

GAMEOTRON focuses on transforming ideas and concepts into playable experiences through a structured, repeatable, and testable development pipeline.

---

## License

This project is licensed under the PolyForm Noncommercial License 1.0.0 — see [LICENSE.md](LICENSE.md) for details.

---

## Lessons learned

Incidents from real runs are recorded in [docs/lessons-learned.md](docs/lessons-learned.md) — currently the one-off run-folder data loss of run `20261205_060731`, which was fully recovered from the GitHub mirror, together with suggestions for a future safeguard.