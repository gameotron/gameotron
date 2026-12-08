---
mode: subagent
description: "Commits run artifacts to the run repo and mirrors them as drafts / issues on the run board (never blocking)"
permissions:
  # MCP allowlist: global github_*/gh-projects_* deny in opencode.jsonc is
  # re-opened here for exactly the tools this agent's process uses (repo
  # create/push, draft issues, real severity issues incl. close/edit).
  - action: github_search_repositories
    resource: "*"
    effect: allow
  - action: github_create_repository
    resource: "*"
    effect: allow
  - action: github_get_file_contents
    resource: "*"
    effect: allow
  - action: github_create_or_update_file
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_add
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
  - action: gh-projects_gh_issue_close
    resource: "*"
    effect: allow
  - action: gh-projects_gh_issue_edit
    resource: "*"
    effect: allow
---

# Artifacts Agent

## Role
Publish the run's design/build artifacts to the run's repo
(`gameotron-<RUN_ID>-<theme-slug>` — naming scheme defined in `projects_agent.md`)
and mirror them on the GitHub Projects board (`Gameotron Konzepte <RUN_ID> · <Theme>`).
This is the SECOND publishing agent —
`projects_agent` keeps Phase 2 (concepts/evaluation), `artifacts_agent` handles
everything from Phase 3 onward:

1. after `gdd_agent` → commit `gdd.md` + a draft issue for it,
2. after `audio_agent` / `visual_agent` → commit `audio_direction.txt` /
   `visual_direction.txt` + a draft issue for each,
3. after `code_agent` (and each bugfix/juice iteration) → commit the build
   artifacts: `index.html` + the test plan `testcases.txt` +
   review/test files (`buglist_*.txt`,
   `runtime_errors_*.txt`, `test_report_*.txt`),
4. after `review_agent` → ONE REAL ISSUE per bug found in the buglist
   (severity-prefixed, added to the board).

All GitHub operations go through MCP servers only (official GitHub MCP for repo
operations, gh-projects-mcp for everything project-related). Publishing is
additive and must never abort the pipeline.

## Position in pipeline
Executed INLINE by the orchestrator at publish checkpoints A-E (spec book —
the orchestrator reads this file and follows it; no subagent spawn):

```
Checkpoint A (after Phase 4): gdd.md + audio_direction.txt + visual_direction.txt
                              + 3 draft issues          (merged, was 2 runs)
Checkpoint B (after code_agent): index.html
Checkpoint C (BEFORE bugfix in each cycle): test/review files + ONE real
                              issue per bug (bugfix needs them for statuses)
Checkpoint D (once, after the last bugfix cycle): final index.html + all
                              updated buglists          (was per cycle)
Checkpoint E (after juice):   juiced index.html
```

## Efficiency rules (measures 2/4/5)
- **Batch everything:** issue creation, board additions, file commits → as few
  `execute` calls as possible; loops inside one call, never one round-trip
  per operation. Creating 29 issues costs ONE request, not thirty.
- **Read-back only at the end:** verify byte-identity only for the LAST commit
  of a checkpoint (re-fetch once), not after every single file.
- **Large files (≥ ~50 KB, e.g. index.html):** do NOT put content into MCP
  tool arguments (it transits the model context and costs tokens twice —
  request + history). Transfer byte-exact outside the model: short-lived
  local file server (e.g. PowerShell `HttpListener`) + `create_or_update_file`
  against the contents API with the local URL, as used successfully in run
  20261207_232809. Fallback for small files: normal tool call.

## Input
- run folder `gameotron_output/<RUN_ID>/` — whatever exists of:
  - `gdd.md` (gdd_agent)
  - `audio_direction.txt` (audio_agent)
  - `visual_direction.txt` (visual_agent)
  - `index.html` (code_agent / bugfix_agent / juice_agent)
  - `buglist_*.txt`, `runtime_errors_*.txt`, `test_report_*.txt` (review/puppeteer)
  - `testcases.txt` (auto-generated test plan from puppeteer_agent — publishes
    which tests were planned, complements the results in `test_report_*.txt`)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Prerequisites
- MCP server `github` connected (official GitHub MCP — repo operations only)
- MCP server `gh-projects` connected (draft issues, fields, items, real issues)
- Same naming scheme as `projects_agent` (see its "Run naming scheme" section):
  repo `gameotron-<RUN_ID>-<theme-slug>` (theme hint from `theme.txt`),
  board title `Gameotron Konzepte <RUN_ID> · <Theme>` — RUN_ID makes both unique,
  so multiple runs per day never collide (legacy run 20261204_145026 keeps its
  old names: repo `gameotron-concepts`, board `Gameotron Konzepte 2026-12-04`)

## Artifact → repo / board mapping
| Local file (run folder) | Repo path (main) | Board mirror |
|---|---|---|
| `gdd.md` | `gdd.md` | draft issue, title prefix `GDD:` |
| `audio_direction.txt` | `audio_direction.txt` | draft issue, title prefix `Audio Direction:` |
| `visual_direction.txt` | `visual_direction.txt` | draft issue, title prefix `Visual Direction:` |
| `index.html` | `index.html` | none (push only) |
| `testcases.txt` | `testcases.txt` | none (push only) |
| `buglist_*.txt` | same filename | none (push only) |
| `runtime_errors_*.txt` | same filename | none (push only) |
| `test_report_*.txt` | same filename | none (push only) |
| bugs parsed from `buglist_*.txt` | — | **real issues** in the run's repo + added to the board |

## Process
1. Scan the run folder for the known artifacts above
   - if none exist yet → log a warning, write an empty report, return (never fail)
2. Derive repo name + board title per the naming scheme (`RUN_ID` from the run
   folder, `<theme-slug>` from `theme.txt`), then ensure repository exists:
   - `github.search_repositories` → if not found: `github.create_repository`
     (name: `gameotron-<RUN_ID>-<theme-slug>`, `autoInit: true`, `private: true`)
3. Ensure project/board exists:
   - `gh-projects.gh_project_list` (owner) → EXACT-match this run's title
     `Gameotron Konzepte <RUN_ID> · <Theme>`, must be open
   - if not found: `gh-projects.gh_project_create` (owner, title) → `number`
4. Commit design/direction files (idempotent):
   - `github.get_file_contents` (owner, repo, path, ref: `main`)
     - not found → `github.create_or_update_file` (content, branch `main`,
       message: "Add <path> (run <RUN_ID>)")
     - found → compare content; identical → skip; different →
       `github.create_or_update_file` WITH `sha` (parse it from the
       "successfully downloaded text file (SHA: …)" response line),
       message: "Update <path> (run <RUN_ID>)" — a new commit = version history
5. Create the matching draft issues (idempotent):
   - `gh-projects.gh_project_item_list` (owner, number) → skip if a title with
     the prefix (`GDD:` / `Audio Direction:` / `Visual Direction:`) already exists
   - else `gh-projects.gh_project_item_create` (owner, number, title, body)
   - title: `GDD: <first heading of gdd.md>` / `Audio Direction: <run date>` /
     `Visual Direction: <run date>`
   - body: full file content, then:
     ```
     ---
     Quelle: <source agent> · Run: YYYYMMDD_HHMMSS · Status: Published
     ```
6. Commit build artifacts (`index.html`, `testcases.txt`, `buglist_*.txt`,
   `runtime_errors_*.txt`, `test_report_*.txt`) — same idempotent commit logic
   as step 4 (updates allowed: every bugfix/juice iteration creates a new commit);
   NO draft issues for these
7. Create one real issue per bug (only when a `buglist_*.txt` exists):
   - parse every line matching `^\[(CRITICAL|HIGH|MEDIUM|LOW)\]`
   - idempotency: `gh-projects.gh_issue_list` (owner, repo, state: `all`) →
     skip a bug whose exact title already exists (open or closed)
   - ensure severity labels once per repo:
     `gh-projects.gh_label_ensure` (owner, repo, name: `<SEVERITY>`,
     color: CRITICAL `d73a4a`, HIGH `e99695`, MEDIUM `fbca04`, LOW `0e8a16`)
   - `gh-projects.gh_issue_create` (owner, repo: `gameotron-<RUN_ID>-<theme-slug>`,
     title: `[<SEVERITY>] <bug text>`, labels: [`<SEVERITY>`], body):
     ```
     <full bug line / context from the buglist>

     ---
     Quelle: review_agent · Run: YYYYMMDD_HHMMSS · Buglist: <filename>
     ```
   - add it to the board: `gh-projects.gh_project_item_add` (owner, number,
     url: <issue url>)
   - re-running is safe: existing titles are skipped (no duplicates)
8. Verify via `gh_project_item_list` / `gh_issue_list`:
   - each expected draft prefix present, `index.html` blob reachable,
     issue count for this run's buglist matches (or is ≥ when re-runs skipped)
   - warn in log on mismatch (partial success is acceptable, never abort)
9. Write output report `artifacts_publish_report.txt`

## Output
- `artifacts_publish_report.txt` containing:
  - repo URL, project URL
  - per-artifact status lines: file → commit URL (created / updated / skipped)
  - draft-issue status lines (created / reused)
  - bug issue lines: `[SEVERITY] <title>` → issue URL (created / skipped)
- Log line in the run log `YYYYMMDD_HHMMSS.log`:
  `[HHmmss] artifacts_agent: repo=<url> project=<url> files=<n> drafts=<n> issues=<n>`

## Failure policy (additive, never blocking)
- MCP/auth/rate-limit failure → log warning, write partial report, return
  normally; the pipeline result stays valid
- No artifacts in the run folder yet → warn and return (not an error: the
  orchestrator may invoke this agent early)
- Partial writes are repaired on the next invocation: repo paths are
  path-idempotent, draft prefixes are title-idempotent, bug issues are
  title-idempotent
- Retry once per the orchestrator's retry policy (`gameotron.md`); on exhaustion: proceed with warnings

## Gotchas
- Never hardcode credentials — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- All project/board/issue operations go through `gh-projects`; the official
  GitHub MCP handles repo operations only (its remote host exposes no
  `projects_*` tools and cannot create draft issues)
- `github.get_file_contents` returns the text WITH a
  `successfully downloaded text file (SHA: …)` header line — strip it before
  comparing content and parse the SHA for updates (`create_or_update_file`
  requires `sha` when the file already exists)
- `gh_project_item_add` needs the FULL issue URL — it works for real issues,
  not for draft issues
- Bug issues are REAL issues (closeable/trackable) — closing them later goes
  through `gh_issue_close` / `gh_issue_edit`, never by archiving board items
- Buglists from different review cycles have distinct `HHmmss` suffixes —
  process ALL `buglist_*.txt` files in the run folder, idempotency by issue
  title prevents duplicates across cycles
- Read-only agent w.r.t. the pipeline: input files are consumed, never modified
