---
mode: subagent
description: "Commits run artifacts to the run repo and mirrors them as drafts / issues on the run board (never blocking)"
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

All GitHub operations go through the shared GitHub API client (`.opencode/lib/github-api`)
using Octokit.js (REST) and GraphQL (Projects v2). Publishing is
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
- **Large files (≥ ~50 KB, e.g. index.html):** do NOT put content into API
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
  - `testcases.txt` (test plan from puppeteer_agent, generated once per run — publishes
    which tests were planned, complements the results in `test_report_*.txt`)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Prerequisites
- GitHub API accessible (REST for repos, GraphQL for Projects v2)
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
   - `searchRepositories()` → if not found: `ensureRepository()`
     (name: `gameotron-<RUN_ID>-<theme-slug>`, `autoInit: true`, `private: true`)
3. Ensure project/board exists:
   - `listProjects()` → EXACT-match this run's title
     `Gameotron Konzepte <RUN_ID> · <Theme>`, must be open
   - if not found: `ensureProjectExists()` (owner, title) → returns project
4. Commit design/direction files (idempotent):
   - `getFileContents(owner, repo, path, ref: 'main')`
     - not found → `commitFile(owner, repo, path, content, message)`
     - found → compare content; identical → skip; different →
       `commitFile()` WITH `sha` (from getFileContents result),
       message: "Update <path> (run <RUN_ID>)" — a new commit = version history
5. Create the matching draft issues (idempotent):
   - `listItems(projectId)` → skip if a title with
     the prefix (`GDD:` / `Audio Direction:` / `Visual Direction:`) already exists
   - else `createDraftIssue(projectId, title, body)`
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
   - idempotency: `getIssueByTitle(owner, repo, title)` →
     skip a bug whose exact title already exists (open or closed)
   - ensure severity labels once per repo:
     `ensureLabel(owner, repo, name: <SEVERITY>, color: ...)`
     color: CRITICAL `d73a4a`, HIGH `e99695`, MEDIUM `fbca04`, LOW `0e8a16`
   - `createIssue(owner, repo, title, body, labels)`:
     ```
     <full bug line / context from the buglist>

     ---
     Quelle: review_agent · Run: YYYYMMDD_HHMMSS · Buglist: <filename>
     ```
   - add it to the board: `addIssueToProject(projectId, issueUrl)`
   - re-running is safe: existing titles are skipped (no duplicates)
8. Verify via `listItems(projectId)` / `listIssues(owner, repo)`:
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
- API/auth/rate-limit failure → log warning, write partial report, return
  normally; the pipeline result stays valid
- No artifacts in the run folder yet → warn and return (not an error: the
  orchestrator may invoke this agent early)
- Partial writes are repaired on the next invocation: repo paths are
  path-idempotent, draft prefixes are title-idempotent, bug issues are
  title-idempotent
- Retry once per the orchestrator's retry policy (`gameotron.md`); on exhaustion: proceed with warnings

## Gotchas
- Never hardcode credentials — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- All project/board/issue operations use the shared client (`projects.ts`, `issues.ts`)
- Repository operations use the shared client (`repos.ts`)
- `getFileContents` returns the text content directly (no header line to strip)
- `addIssueToProject` needs the FULL issue URL — it works for real issues,
  not for draft issues
- Bug issues are REAL issues (closeable/trackable) — closing them later goes
  through `closeIssue` / `editIssue`, never by archiving board items
- Buglists from different review cycles have distinct `HHmmss` suffixes —
  process ALL `buglist_*.txt` files in the run folder, idempotency by issue
  title prevents duplicates across cycles
- Read-only agent w.r.t. the pipeline: input files are consumed, never modified
- Uses shared client from `.opencode/lib/github-api` (Octokit.js + GraphQL)