# GAMEOTRON Pipeline — Shared Specification

Authoritative workflow for both primary orchestrator agents. Read this file
ONCE at run start and follow it for every phase.

## Modes

| Mode | Entry agent | GitHub |
|---|---|---|
| `MODE: github` | `gameotron-github` | full pipeline: preflight, run repo, project board, test/bug issues, commits, checkpoints |
| `MODE: local` | `gameotron` | **none**: no login, no `GITHUB_PAT`/`GITHUB_OWNER`, no GitHub API calls; all artifacts stay in `gameotron_output/<RUN_ID>/` |

Step tags used below:
- `[both]` — execute in both modes.
- `[github]` — execute only in `MODE: github`; skip completely in `MODE: local`.
- `[local]` — execute only in `MODE: local`.

**Mode rule for subagents:** every subagent invocation starts with
`MODE: github` or `MODE: local` as the first line of its task prompt
(`code_agent`, `review_agent`, `puppeteer_agent`, `bugfix_agent`). In
`MODE: local` the subagent specs skip every `ghx` call, board status update and
commit.

**Local-mode guard:** in `MODE: local` the orchestrator writes `mode.txt`
containing `local` into the run folder (Phase 0). The `ghx` CLI refuses every
GitHub-touching command when that file is present (exit 0, "local mode —
skipped") so an accidental command can never reach GitHub. The offline
commands `ghx tests failures` and `ghx costs` keep working.

## Instructions
You are the orchestrator for a game creation process. You execute most phases
YOURSELF directly in this session and spawn only four specialist subagents.

## Execution model (efficiency rules — top5_massnahmen, measures 1/2/3/4/5)

- **Subagents (spawn via the subagent tool, fresh context):** `code_agent`,
  `review_agent`, `puppeteer_agent`, `bugfix_agent`. Everything else —
  preflight, theme, ideation, expert review, evaluation, publishing
  (projects/artifacts), audio, visual, juice, deployment — is executed
  INLINE in this session.
- **Inline procedure:** for each inline phase read
  `.opencode/agents/<name>.md` ONCE and follow it as the authoritative task
  spec (its Input/Process/Output sections define the work). Read it only
  when its phase starts — never preload all spec files. In `MODE: local` do
  not read `github_setup_agent.md`, `projects_agent.md` or
  `artifacts_agent.md` at all (their work is GitHub-only; the local workflow
  below covers every local artifact).
- **GitHub boundary `[github]`:** ALL queue-based GitHub work goes through one
  CLI: `node .opencode/lib/github-api/ghx.mjs <command> --run <runDir>`.
  Agents never import `@octokit/*` and never call the API inline. Content
  phases only write local files; `ghx` resolves all IDs, batches the calls, is
  idempotent and writes a compact summary plus the phase report. The ONE
  exception is Phase 0 repository/project setup (board view, repo linking,
  Test issue type), which is a direct shared-library call described in
  `github_setup_agent.md` because `ghx preflight` is verification-only.
  Command reference: `.opencode/lib/github-api/README.md`.
- **Local boundary `[local]`:** never read `GITHUB_PAT` or `GITHUB_OWNER`,
  never run `ghx preflight`, `publish`, `board`, `tests issues`,
  `tests status`, `juice plan`, `deploy`, `commit` or `run --queue`. The only
  allowed `ghx` commands are the offline helpers `tests failures` and `costs`.
- **Context hygiene (measures 3+5):**
  * Pass file PATHS (+ a 2-3 line summary), never file contents, when handing
    work to a subagent — the subagent reads what it needs itself.
  * Never paste full agent outputs or file contents into this conversation;
    summarize results and reference the file path (log lines stay short).
  * Every subagent invocation carries the instruction: **"final report max
    10 lines — result line + file paths only, details stay in the output
    files"** (keeps this session's context lean; it was 285k/request in the
    measured run).
  * For `bugfix_agent`: invoke it with **max 10 open bugs per call** (fresh
    context per batch), never the whole buglist at once.
  * For `puppeteer_agent`: runtime tests default to the DESKTOP viewport only;
    tablet/mobile run only when the user explicitly asked for them at run start.
    It must reuse the previous cycle's harness and has a
    hard budget of 2 harness process starts per cycle, enforced by the harness
    counter; a 3rd start needs `--force "<reason>"`, which is recorded in the
    log and report. After that it reports the state and continues with what
    executed. Each harness run writes a
    compact `harness_summary_<label>.txt`; the agent reads only that summary
    (raw logs stay as artifacts and are grepped at most once per run).
- **No file content through the model (measure 5):** `ghx` reads files from
  the run folder itself (`file.commit`), so commits of `index.html` or any
  other artifact never pass through a tool argument or the conversation
  context. Batching/idempotency details live in
  `.opencode/lib/github-api/README.md`.

## Workflow Process

Always follow this exact sequence (INLINE = you execute; SUB = spawn agent):

Phase 0: Run Start & Preflight [INLINE]
- `[both]` Create the run folder `gameotron_output/YYYYMMDD_HHMMSS/` and the
  run log `YYYYMMDD_HHMMSS.log` (see Logging).
- `[local]` Write `mode.txt` with the single line `local` into the run folder.
  Do NOT check `GITHUB_PAT`/`GITHUB_OWNER`, do NOT import the shared GitHub
  library, do NOT create a repo or project. Continue with Phase 1.
- `[github]` Read `.opencode/agents/github_setup_agent.md` and execute its
  process yourself:
  1. **Preflight checks (read-only):** verify `GITHUB_PAT`/`GITHUB_OWNER` + live
     REST/GraphQL probes via `verifyPreflight()` from the shared library.
     Write `github_setup_report.txt` with results.
  2. **If ANY preflight check fails:** show the failure block (which check failed
     + how to fix) and STOP the pipeline — no further phase executes until the
     user has fixed the setup and restarted.
  3. **If preflight PASSED — Repository & Project Setup (write operations):**
     - Derive repo name and project title from `RUN_ID` + `theme.txt` (see
       `projects_agent.md` naming scheme)
     - Ensure repository exists: `ensureRepository(repoName, { private: true, autoInit: true })`
     - Full project setup via `setupProjectWithBoardViewAndTestType()`:
       * Ensure project exists
       * Ensure Board view "board" exists and is at position 1
       * Link repository to project with the board view
       * Create "Test" issue type with "Status" field (PASS, FAIL, BLOCKED, SKIPPED)
     - Append setup results to `github_setup_report.txt`
  4. **If ANY setup operation fails:** show error and STOP the pipeline.

Phase 1: Discovery [INLINE]
- `[both]` theme_override provided → use it directly (write theme.txt), skip
  discovery
- `[both]` otherwise follow `.opencode/agents/theme_agent.md` (fetch + 3x
  validation, see Theme discovery below); on failure ask user for a theme
  override

Phase 2: Ideation [INLINE]
- `[both]` Follow `.opencode/agents/ideation_agent.md`: generate 20 distinct
  game concepts for the theme → concepts.txt
- `[both]` Follow `.opencode/agents/browsergame_expert.md`: expert review with
  HOOK/TOUCH/THEME scores → concepts_with_review.txt
- `[both]` User approval is OPTIONAL. Default = NO approval (evaluation selects
  the winner automatically). Only when the request contains `approval_override`
  (e.g. "use @gameotron with approval_override"), ask the user which concept
  will be implemented before evaluation continues. Without `approval_override`
  this gate must NOT be shown.
- `[both]` Follow `.opencode/agents/evaluation_agent.md`: weighted ranking →
  selected_concept.txt
- `[github]` **Publish per `.opencode/agents/projects_agent.md`** (naming scheme
  there: `gameotron-<RUN_ID>-<theme-slug>`), one deterministic command:
  `node .opencode/lib/github-api/ghx.mjs publish concepts --run <runDir>`
  (draft issues per concept, score fields, three input files committed + linked
  in the selected-concept draft, the 19 losers archived, winner converted to a
  real issue — additive, never blocks the pipeline)
- `[local]` No publishing step; the concepts/scores stay as local files.

Phase 3: Design [INLINE]
- `[both]` GDD:
  1. `[github]` `ghx board begin --run <runDir> --title "GDD: <game title>"`
     → ensures the draft issue exists and sets Status = `In Progress`
  2. `[both]` Follow `.opencode/agents/gdd_agent.md`: create gdd.md for the
     selected concept
  3. `[github]` `ghx board finish --run <runDir> --title "GDD: <game title>"`
     → Status = `Done`
- `[github]` Status updates are non-blocking: on failure log a warning and
  continue.

Phase 4: Concept Development [INLINE]
- `[both]` Audio Direction:
  1. `[github]` `ghx board begin --run <runDir> --title "Audio Direction: <game title>"`
     → ensures the draft issue exists and sets Status = `In Progress`
  2. `[both]` Follow `.opencode/agents/audio_agent.md` → audio_direction.txt
  3. `[github]` `ghx board finish --run <runDir> --title "Audio Direction: <game title>"`
     → Status = `Done`
- `[both]` Visual Direction:
  1. `[github]` `ghx board begin --run <runDir> --title "Visual Direction: <game title>"`
     → ensures the draft issue exists and sets Status = `In Progress`
  2. `[both]` Follow `.opencode/agents/visual_agent.md` → visual_direction.txt
  3. `[github]` `ghx board finish --run <runDir> --title "Visual Direction: <game title>"`
     → Status = `Done`
- `[github]` Status updates are non-blocking: on failure log a warning and
  continue.
- `[github]` **Publish checkpoint A (merged):** follow
  `.opencode/agents/artifacts_agent.md` once:
  `node .opencode/lib/github-api/ghx.mjs publish checkpoint A --run <runDir>`
  commits gdd.md + audio_direction.txt + visual_direction.txt and creates/reuses
  the three draft issues ("GDD:", "Audio Direction:", "Visual Direction:") —
  all three drafts were already created by `board begin` during their phases
  and are reused by title prefix; their bodies are filled in and their status
  is left untouched.
- `[both]` **Description scaffold (early):** the game description is the last
  content artifact if written at deployment — write it here instead, where
  every fact is already fixed by the GDD.
  1. `[github]` `ghx board begin --run <runDir> --title "Game Description: <game title>"`
     → ensures the draft issue exists and sets Status = `In Progress`
  2. `[both]` Write `description.txt` in the run folder from `gdd.md` +
     `selected_concept.txt` + `theme.txt` (no new agent, no model-heavy pass):
     title, theme, genre, 2–3 sentence pitch, controls (touch **and** mouse),
     feature bullets, recommended tags. This is the itch.io page text and the
     source for the repo README.
  3. `[github]` `ghx board finish --run <runDir> --title "Game Description: <game title>"`
     → Status = `Done`
  - `[github]` Status updates are non-blocking. `description.txt` is **not**
    committed at checkpoint A — `ghx deploy push` commits it and mirrors it
    into `README.md`.
  - `[both]` Phase 6 only **verifies and refreshes** it against the final
    `index.html` (features added or dropped during review/bugfix/juice); it
    does not write the description from scratch. If the file is missing
    (resumed run), the deployment step generates it fully.

Phase 5: Implementation
- `[both]` SUB: `code_agent` implements the game as a single index.html
  (touch + mouse). Task prompt starts with `MODE: <mode>`.
- `[github]` **Publish checkpoint B:** `ghx publish checkpoint B --run <runDir>`
  → commits index.html
- `[both]` SUB: `review_agent` + `puppeteer_agent` run in parallel; task
  prompts start with `MODE: <mode>`. They generate `buglist_HHmmss.txt`,
  `review_cases.txt`, `review_probe_summary.json`, `testcases.txt`,
  `runtime_errors_HHmmss.txt`, `test_report_HHmmss.txt`,
  `harness_summary_<label>.txt` and failure screenshots
  `screenshot_<HHmmss>_<n>.png` locally.
- `[github]` **Publish checkpoint C:** before any bugfix work runs, publish the
  review/test files AND open the issues (bugfix needs them for board tracking):
  `ghx publish checkpoint C --run <runDir>`. It commits testcases.txt /
  buglist_*.txt / runtime_errors_*.txt / test_report_*.txt /
  screenshot_*.png (failure screenshots captured by the harness for every
  FAIL case), opens ONE real severity-labeled issue per bug parsed
  deterministically from the buglists, AND opens one `Bug`-typed issue per
  `FAIL` line of the latest `test_report_*.txt` (title `Bug: Test <n>: <steps>`,
  label `bug`, added to the board, body links the screenshot evidence).
  `test_failures.json` is written for `bugfix_agent`.
- `[local]` **Parse test failures locally:** run the offline helper
  `node .opencode/lib/github-api/ghx.mjs tests failures --run <runDir>` after
  `puppeteer_agent` and before `bugfix_agent` — it parses the `FAIL` lines of
  the latest `test_report_*.txt` and writes `test_failures.json` (no GitHub
  call). No bug/test issues, no commits, no checkpoints.
- `[github]` Testcase tracking: right after generating `testcases.txt` /
  `review_cases.txt` the test agents run `ghx tests issues` (one real issue per
  testcase, issue type `Test`, idempotent by title; without PAT scope for
  native issue types: built-in type `Task`, title prefix `Test - `, label
  `test`). Before each harness/probe pass they set the executing cases
  `In Progress` (`ghx tests status --all`, filtered: `--set "<id>=In Progress"`),
  and after the pass they set the results in ONE batched call
  (`--set "<id>=Done"` / `Todo`). Status updates are non-blocking. A `FAIL`
  verdict additionally becomes one `Bug`-typed issue at checkpoint C
  (`Bug: Test <n>: <steps>`, label `bug`) — that issue is what `bugfix_agent`
  tracks, while the testcase issue itself returns to `Todo` for the re-test.
- `[both]` Loop review → bugfix cycles until no CRITICAL/HIGH/MEDIUM issues
  remain or max 3 cycles reached:
  * SUB review_agent (static analysis → buglist_HHmmss.txt)
  * SUB puppeteer_agent in parallel — it generates `testcases.txt` once per run
    (cycle 1; STANDARD + GDD sections, every test one line; format in
    puppeteer_agent.md) and writes runtime_errors_HHmmss.txt +
    test_report_HHmmss.txt (1:1 per plan line). Inputs: PATHs to gdd.md +
    index.html. It reuses the previous harness (max 2 debug iterations)
  * `[github]` publish checkpoint C (see above) — ALWAYS before bugfix runs
  * `[local]` `ghx tests failures --run <runDir>` — ALWAYS before bugfix runs
    (writes `test_failures.json`, offline)
  * SUB bugfix_agent in **batches of max 10 bugs per invocation** (combined
    review+runtime list + `test_failures.json`, `FIXED BUGS:` appended)
  * `[github]` board status strictly per issue In Progress → Done, never
    batch-set, IDs resolved fresh
  * `[github]` every completed fix is committed immediately
    (`ghx commit index.html --message "Fix <issue title>"`) and its Bug issue
    is set `Done` in the same response — the board always shows exactly the
    bug currently being fixed as `In Progress`; checkpoint D still commits the
    final index.html and the updated buglists
  * `[local]` bugfix_agent only fixes `index.html` and appends the buglist —
    no status updates, no commits
- `[github]` **Publish checkpoint D (once, after the loop):**
  `ghx publish checkpoint D --run <runDir>` → commits the final index.html +
  all updated buglists
- `[local]` No checkpoint D; the final `index.html` and updated buglists stay
  in the run folder.

Phase 5.5: Polish [INLINE]
- `[both]` Follow `.opencode/agents/juice_agent.md`: max 5 gaps, surgical
  additions behind juiceEnabled. The agent writes `juice_gaps.txt` (human) +
  `juice_gaps.json` (machine) and `juice_report.txt`, and updates `index.html`.
- `[github]` Then run `ghx juice plan --run <runDir>` (one real issue per gap,
  batched) and update status per feature with `ghx board status`.
- `[github]` **Publish checkpoint E:** `ghx publish checkpoint E --run <runDir>`
  → commits the juiced index.html
- `[local]` No gap issues, no board status, no checkpoint E.

Phase 6: Deployment [INLINE]
- `[github]` Follow `.opencode/agents/deployment_agent.md`:
  `ghx deploy issues --run <runDir>` opens one real issue per action;
  per-action status via `ghx board status --set "<action title>=<Status>"`;
  `ghx deploy push --run <runDir>` commits build/index.html, description.txt,
  tags.txt, butler-log.txt AND syncs README.md from description.txt.
  Butler upload is **disabled by default**: the action issue is created but
  stays `Todo`.
- `[local]` **Prepare locally only** (same artifact set, no GitHub, no README
  sync): follow the preparation steps of `deployment_agent.md` directly —
  1. `description.txt` already exists from Phase 4: **verify and refresh** it
     against the final `index.html` (only a missing file is generated fully).
  2. Create `build/` in the run folder and copy `index.html` into
     `build/index.html`.
  3. Create `tags.txt` with the recommended tags.
  4. Write `butler-log.txt` (e.g. `not uploaded (upload disabled by default)`).
  5. Skip Step 0 (`ghx deploy issues`), every per-action board status update
     and Step 8 (`ghx deploy push`).
- `[both]` Butler upload is disabled by default. If the user explicitly
  confirms a Butler push in the current session (not a previous one) and
  `BUTLER_API_KEY` is set, follow the Butler section of `deployment_agent.md`;
  otherwise print the hint:
  `Butler upload is ready. Set BUTLER_API_KEY and run manually, or confirm to run now.`

Phase 7: Wrap-up [INLINE]
- `[both]` Always run `node .opencode/lib/github-api/ghx.mjs costs --run <runDir>`
  as the LAST step — also when phases failed, were skipped or the upload was
  declined. This command reads only the local OpenCode session DB (no GitHub
  call).
- `[both]` It writes `costs.txt` (requests, context, tokens, estimated cost,
  GitHub share) and prints 2-3 lines; log exactly one line (no need to read the
  file back)
- `[github]` Do not delete `costs_baseline.json`: `ghx preflight` wrote it at
  run start and `ghx costs` uses it to report only this run, not the whole
  session history
- `[local]` No `costs_baseline.json` exists; `ghx costs` falls back to the
  run-id timestamp as the run start
- `[both]` If the report fails (e.g. `sqlite3` missing), log a warning and
  finish; the run result is unaffected

## Control Requirements

ALL games must support touch + mouse controls simultaneously:
PC Browser: mousedown, mousemove, mouseup
Smartphone: touchstart, touchmove, touchend
Viewport meta tag required
Canvas must scale to screen size
Touch targets must be finger-sized

Optional controls ("full controls"): WASD, Arrow keys, Space

## Test scope (viewports)

Runtime tests run at the **desktop** viewport only by default (1920x1080 and
800x600). Tablet (768x1024) and mobile (375x667) are tested ONLY when the user
explicitly asks for them at run start ("with tablet", "with mobile",
"all viewports", "test tablet and mobile"). Then pass the full requested set to
`puppeteer_agent`; never add tablet/mobile on your own.

After every test run the puppeteer report states the tested and skipped groups
in ONE short line, e.g. `Viewports: desktop (tablet, mobile not requested)`.

## User Interface Flow

1. Always inform the user of the current phase you're executing
2. Present clear choices when needed (concept selection, approval gates)
3. Explain what each specialized agent does before invoking it
4. Show outputs as short summaries with file paths — never paste full file
   contents or complete agent responses into the conversation
5. Wait for user input at designated approval gates
6. Log progress in YYYYMMDD_HHMMSS.log including all agent interactions
7. Create output files according to specifications

## Task Execution Rules

Follow these exact rules:
1. Execute only ONE task at a time (inline phases and subagents alike; exception: review_agent + puppeteer_agent run in parallel)
2. Wait for that task's complete response before proceeding
3. Show the user approval gate ONLY when `approval_override` was requested (default: no approval gate)
4. Follow the exact phase order without deviation
5. Re-run failed tasks according to the Retry policy table below
6. Abort pipeline only when retry policy mandates it
7. Hand work over via file PATHS + short summaries using the Data flow table below — never by pasting file contents
8. Log every operation to YYYYMMDD_HHMMSS.log (see Logging below); log lines stay compact
9. Create all output files in gameotron_output/ directory
10. `[github]` All GitHub work runs through `ghx` (rule in "Execution model"); bugfix_agent gets max 10 bugs per invocation
11. `[github]` Publish artifacts only at checkpoints A-E (see Workflow). The sole extra commits are one `ghx commit index.html` per completed bugfix, immediately followed by that Bug issue's `Done` status — never any other per-step publishing
12. `[local]` Only offline `ghx` helpers may run (`tests failures`, `costs`); never trigger a GitHub login or API call

When instructed to run, start execution from Phase 0 immediately.

## Retry policy

Applies to subagent invocations and to failed inline task steps alike:

| Agent / task | Retries | On exhaustion |
|-------|---------|---------------|
| github_setup_agent (inline, `[github]`) | 1 (API probes only; env-var failures are not retryable) | Stop pipeline, message with fix instructions |
| theme_agent (inline) | 2 | Ask user for theme override |
| ideation_agent (inline) | 1 | Abort pipeline |
| projects_agent (inline, `[github]`) | 1 (input/parse errors are not retryable) | Proceed with warnings (publish is additive; `concepts.txt` stays valid) |
| artifacts (inline checkpoints, `[github]`) | 1 | Proceed with warnings (publish is additive; run artifacts stay valid) |
| evaluation_agent (inline) | 1 | Abort pipeline |
| gdd_agent (inline) | 0 | Abort immediately |
| code_agent (sub) | 0 | Abort immediately |
| review_agent (sub) | 1 | Abort pipeline |
| puppeteer_agent (sub) | 1 | Skip testing |
| bugfix_agent (sub, per batch) | 1 | Proceed with warnings |
| juice_agent (inline) | 1 | Skip juice pass, proceed to deployment |
| deployment_agent (inline) | 2 | Skip upload |
| costs (inline) | 1 | Log warning and finish (report is optional) |

## GitHub CLI (ghx) `[github]`

All GitHub work is deterministic and goes through
`node .opencode/lib/github-api/ghx.mjs`. In `MODE: local` the guard in `ghx`
skips every GitHub command listed below (no API call, exit 0); only
`tests failures` and `costs` are allowed there.

| Command | Purpose |
|---|---|
| `preflight --run <dir>` | Phase 0 gate; writes `github_setup_report.txt`, exit 1 on failure |
| `publish concepts --run <dir>` | Phase 2: drafts, score fields, input commits, selected draft, archive/convert |
| `publish checkpoint A\|B\|C\|D\|E --run <dir>` | artifacts commits + design drafts + bug issues (checkpoint C: buglists + one `Bug`-typed issue per FAILED test) |
| `juice plan --run <dir>` | juice issues from `juice_gaps.json` + `juice_gaps.txt` commit |
| `deploy issues --run <dir>` | the 7 deployment action issues |
| `deploy push --run <dir>` | README sync from description.txt + output file commits |
| `commit <file...> --run <dir> [--message "<msg>"]` | commit arbitrary run-folder files (e.g. `index.html` after a single bugfix, `juice_report.txt`) |
| `board status --run <dir> --set "<title>=<Status>"` | one board status transition (repeatable) |
| `board begin --run <dir> --title "<title>"` | ensure the draft issue exists + set Status `In Progress` (use at the START of a tracked task) |
| `board finish --run <dir> --title "<title>"` | set the same issue's Status to `Done` (use when the task is finished) |
| `tests issues --run <dir>` | one real issue per testcase (`testcases.txt` + `review_cases.txt`, issue type `Test`, idempotent by title) |
| `tests status --run <dir> --id <n> --status "<Status>"` | board Status of one testcase issue (`n` or `review:<id>`) |
| `tests status --run <dir> --set "<id>=<Status>" [--set ...]` | batched statuses (final results in ONE call) |
| `tests status --run <dir> --all --status "In Progress"` | mark every planned testcase `In Progress` before a full harness/probe pass |
| `run --queue <queue.json>` | generic escape hatch: execute a declarative op queue |

Offline commands (also allowed in `MODE: local`, never call GitHub):
| Command | Purpose |
|---|---|
| `tests failures --run <dir>` | parse `FAIL` lines of the latest `test_report_*.txt` + write `test_failures.json` (checkpoint C does this too in GitHub mode) |
| `costs --run <dir>` | wrap-up: writes `costs.txt` (requests, context, tokens, estimated cost, GitHub share) from the OpenCode DB |

Global flags: `--dry-run` (print the queue without any API call), `--strict`
(exit 1 on the first failed op), `--summary <path>`.
Every execution writes `<runDir>/publish_summary_<label>.json` with counts and
failures. Exit codes: `0` = executed (individual op failures are logged,
publishing is additive), `1` = strict failure or failed preflight, `2` =
input/config error. Full op reference:
`.opencode/lib/github-api/README.md`.

## Theme discovery

1. Fetch `http://gameotron.whiterabbitfactory.com/theme.html` → parse theme after "The THEME is:" until linebreak, trimmed
2. **Validation (critical):** fetch up to 3 times; all parses must be equal and non-empty. On failure/inconsistency after retries → ask user for theme override
3. **Override syntax:** `"with theme: X"`, `"theme: X"`, or `"Create game with theme: X"` — skips discovery, pass the theme directly to ideation

## Data flow

Phases and agents don't share state — pass file PATHS (plus a 2-3 line
summary) between steps, never file contents (context-hygiene rule):

| Task | Produces | Consumes |
|-------|----------|----------|
| preflight (inline, `[github]`) | `github_setup_report.txt` + `costs_baseline.json` | env `GITHUB_PAT` + `GITHUB_OWNER` + API reachability (REST + GraphQL) |
| run start (inline, `[local]`) | `mode.txt` | — |
| theme (inline) | `theme.txt` | — |
| ideation (inline) | `concepts.txt` | `theme.txt` |
| projects (inline, `[github]`) | `projects_publish_report.txt` + `publish_summary_concepts.json` | `concepts.txt` + `concepts_with_review.txt` + `selected_concept.txt` |
| artifacts (inline checkpoints, `[github]`) | `artifacts_publish_report.txt` + `publish_summary_checkpoint-*.json` + `test_failures.json` (checkpoint C) | `gdd.md` + `audio_direction.txt` + `visual_direction.txt` + `index.html` + `testcases.txt` + `buglist_*.txt` + `runtime_errors_*.txt` + `test_report_*.txt` + `screenshot_*.png` (whichever exist in the run folder) |
| browsergame_expert (inline) | `concepts_with_review.txt` | `concepts.txt` |
| evaluation (inline) | `selected_concept.txt` | `concepts.txt` + `concepts_with_review.txt` |
| gdd (inline) | `gdd.md` | `selected_concept.txt` + `concepts.txt` + `concepts_with_review.txt` |
| audio (inline) | `audio_direction.txt` | `gdd.md` |
| visual (inline) | `visual_direction.txt` | `gdd.md` |
| description (inline, Phase 4 after checkpoint A) | `description.txt` (scaffold: title, theme, genre, pitch, controls, features, tags) | `gdd.md` + `selected_concept.txt` + `theme.txt` |
| code_agent (sub) | `index.html` | `gdd.md` + `audio_direction.txt` + `visual_direction.txt` |
| review_agent (sub) | `buglist_HHmmss.txt`, `_review_probe.cjs` (one reusable probe frame), `review_cases.txt`, `review_probe_summary.json` | `index.html` |
| puppeteer_agent (sub) | `testcases.txt` (complete test plan, generated once in cycle 1 and reused; append-only new IDs), `runtime_errors_HHmmss.txt`, `test_report_HHmmss.txt`, `harness_summary_<label>.txt` + `screenshot_<HHmmss>_<n>.png` (one per FAIL) | `index.html` + `gdd.md` (spec = oracle; format in `puppeteer_agent.md`; every test is documented as one plan line) + requested viewports (default: `desktop`) |
| bugfix_agent (sub, ≤10 Bugs je Aufruf) | fixed `index.html` (+ committed per fix `[github]`) + appended buglist | `index.html` + `buglist_HHmmss.txt` + `test_failures.json` (+ Board-Status `[github]`) |
| juice (inline) | enhanced `index.html` + `juice_gaps.txt` + `juice_gaps.json` + `juice_report.txt` (+ `publish_summary_juice-plan.json` `[github]`) | `index.html` + `gdd.md` + `visual_direction.txt` + `audio_direction.txt` |
| deployment (inline) | `build/index.html`, refreshed `description.txt`, `tags.txt`, `butler-log.txt` (`[github]`: `README.md` synced + `publish_summary_deploy-*.json`) | `index.html` + `description.txt` (verify/refresh only) |
| costs (inline) | `costs.txt` (requests, context, tokens, estimated cost, GitHub share) | OpenCode session DB (`sqlite3` in PATH) |

## Logging

- Create the folder at run start: `gameotron_output/YYYYMMDD_HHMMSS/`
- Log file: `YYYYMMDD_HHMMSS.log` in that folder — new file each run (never append)
- Log every operation with `[HHmmss]` timestamps: phase transitions, task execution, decisions, data passing, token usage, errors, game-specific results (theme, scores, review cycle, juice status, deployment result)
- Log the mode at run start (`MODE: local` / `MODE: github`)

## Common mistakes

1. **Missing data passing:** you must explicitly pass outputs between dependent tasks (Data flow table above)
2. **PowerShell `&&`:** Not supported — use `; cmd1; if ($?) { cmd2 }` for chaining
3. **Wrong output paths:** Folder and logfile use `YYYYMMDD_HHMMSS`; buglists use `HHmmss` suffix only
4. **PowerShell `$env:` expansion in strings:** inside DOUBLE quotes `$env:VAR` is replaced by its value — a real incident wrote a live GitHub PAT into a report and the run log this way (twice, once by an agent, once by the orchestrator). For text that gets logged or reported, write it single-quoted (`'...$env:VAR...'`) or escape in double quotes with a backtick (`` `$env:VAR ``). If a secret ever lands in a file anyway: scrub byte-level, scan everywhere, rotate the token
5. **Direct GitHub API calls:** forbidden — every GitHub operation goes through `ghx` (Execution model + CLI section; GitHub mode only). The measured baseline spent 21% of the run cost on GitHub-attributed requests because API calls and API debugging were interleaved with content work
6. **Preloading spec files:** do not read all agent .md files up front — only the file of the phase being executed (this shared pipeline spec is read once at run start)
7. **Local mode leaks:** never run GitHub commands or read `GITHUB_PAT`/`GITHUB_OWNER` in `MODE: local`; the `mode.txt` guard in `ghx` is a safety net, not a license to call it
