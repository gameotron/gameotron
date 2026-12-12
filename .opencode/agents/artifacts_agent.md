---
mode: subagent
description: "Commits run artifacts to the run repo and mirrors them as drafts / issues on the run board (via the deterministic ghx publisher, never blocking)"
---

# Artifacts Agent

## Role
Publish the run's design/build artifacts to the run's repo
(`gameotron-<RUN_ID>-<theme-slug>`) and mirror them on the board
(`Gameotron Konzepte <RUN_ID> · <Theme>`). This is the SECOND publishing phase —
`projects_agent` keeps Phase 2 (concepts/evaluation), `artifacts_agent` handles
everything from Phase 3 onward.

The publishing itself is deterministic and lives in the shared publisher.
This spec only decides WHICH checkpoint is due and reads the command summary.

All GitHub operations go through
`node .opencode/lib/github-api/ghx.mjs` (command reference:
`.opencode/lib/github-api/README.md`). Agents never call Octokit or the API
directly. Because the publisher reads files from disk, `index.html` and every
other artifact are committed **without their content entering the model
context** — no tool argument, no local file server, no byte-exact workaround.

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

## Input
- run folder `gameotron_output/<RUN_ID>/` — whatever exists of:
  - `gdd.md` (gdd_agent)
  - `audio_direction.txt` (audio_agent)
  - `visual_direction.txt` (visual_agent)
  - `index.html` (code_agent / bugfix_agent / juice_agent)
  - `buglist_*.txt`, `runtime_errors_*.txt`, `test_report_*.txt` (review/puppeteer)
  - `screenshot_*.png` (harness failure screenshots, one per FAIL case)
  - `testcases.txt` (test plan from puppeteer_agent, generated once per run)
  - `review_cases.txt` (static probe cases from review_agent, one Test issue per line)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Prerequisites
- GitHub API accessible (the `ghx preflight` command already gated the run)
- Naming scheme from `projects_agent.md`: repo
  `gameotron-<RUN_ID>-<theme-slug>`, board
  `Gameotron Konzepte <RUN_ID> · <Theme>` — both derived by the publisher

## Artifact → repo / board mapping (publisher behavior)
| Local file (run folder) | Repo path (main) | Board mirror |
|---|---|---|
| `gdd.md` | `gdd.md` | draft issue, title prefix `GDD:` |
| `audio_direction.txt` | `audio_direction.txt` | draft issue, title prefix `Audio Direction:` |
| `visual_direction.txt` | `visual_direction.txt` | draft issue, title prefix `Visual Direction:` |
| `index.html` | `index.html` | none (push only) |
| `testcases.txt` | `testcases.txt` | one **Test issue per line** — created by `puppeteer_agent` via `ghx tests issues`, not by checkpoint C (push only here); without PAT scope: type `Task`, title prefix `Test - `, label `test` |
| `review_cases.txt` | `review_cases.txt` | one **Test issue per line** — created by `review_agent` via `ghx tests issues` (push only here) |
| `buglist_*.txt` | same filename | **real issues** in the run's repo + added to the board |
| `runtime_errors_*.txt` | same filename | none (push only) |
| `test_report_*.txt` | same filename | one **`Bug`-typed issue per FAILED test** (title `Bug: Test <n>: <steps>`, label `bug`, body links the screenshot) + `test_failures.json` |
| `screenshot_*.png` | same filename | none (evidence commit; referenced as `Screenshot:` in the Bug issue body) |

## Process
1. Determine the due checkpoint from the orchestrator's phase.
2. Run exactly one command from the workspace root:

   ```
   node .opencode/lib/github-api/ghx.mjs publish checkpoint <A|B|C|D|E> --run gameotron_output/<RUN_ID>
   ```

   The publisher then:
   - ensures repo (+ board only when drafts/issues are due),
   - commits the checkpoint's files (path-idempotent, compares content, creates
     a new commit per changed file),
   - for A: creates/reuses the three design draft issues (idempotent by title
     prefix; body = file content + source footer). The "GDD:", "Audio
     Direction:" and "Visual Direction:" drafts normally already exist because
     `ghx board begin` created them when their work started — they are reused
     by prefix, their bodies are updated with the finished file content, and
     their Status set by `board begin`/`board finish` is left untouched,
   - for C: parses every `[CRITICAL|HIGH|MEDIUM|LOW]` entry from all
     `buglist_*.txt` files (everything after `FIXED BUGS:` is ignored), ensures
     the severity labels, creates one real issue per bug (idempotent by exact
     title) and adds it to the board (guarded against duplicates). It also
     parses the `FAIL` lines of the latest `test_report_*.txt`,
     creates one `Bug`-typed issue per failed test (title
     `Bug: Test <n>: <steps>`, label `bug`, board status stays `Todo`, body
     references the `screenshot_<HHmmss>_<n>.png` evidence when present) and
     writes `test_failures.json` for `bugfix_agent`. The screenshots
     themselves are committed as files (`screenshot_*`).
3. Read the command output (3–6 lines): `ops=… ok=… failed=…`, summary path,
   up to five failures. Full details:
   - `artifacts_publish_report.txt` (human report)
   - `publish_summary_checkpoint-<X>.json` (machine-readable counts)
4. Log ONE compact line, e.g.:
   `[HHmmss] artifacts_agent: checkpoint C ok=<n> failed=<n> report=artifacts_publish_report.txt`
   Do not read the report back and do not list board items yourself.
5. If nothing was published (`checkpoint <X>: no files to publish`), log that
   and continue — publishing is additive, never an abort condition.

## Output
- `artifacts_publish_report.txt` (written by ghx)
- `publish_summary_checkpoint-<X>.json` (written by ghx)
- `test_failures.json` (checkpoint C only — failed tests for `bugfix_agent`)
- Log line in `YYYYMMDD_HHMMSS.log`

## Failure policy (additive, never blocking)
- Exit code `0` with `failed>0` → log the first failures as warnings and
  continue; run artifacts stay valid locally
- Exit code `2` → input/config error (missing run folder, unreadable file,
  missing `GITHUB_OWNER`): report it, keep local artifacts, continue with
  warnings
- No files for this checkpoint → not an error (e.g. an early invocation)
- Re-running any checkpoint is safe: repo paths are path-idempotent, draft
  prefixes are title-idempotent, bug issues are title-idempotent, board adds
  are guarded by issue URL/title

## Gotchas
- Never call the GitHub API directly — `ghx` is the only interface
- The Phase-3 GDD and the Phase-4 production of `audio_direction.txt` /
  `visual_direction.txt` carry their own status tracking: the orchestrator runs
  `ghx board begin` (→ `In Progress`) before the work and `ghx board finish`
  (→ `Done`) after it. Checkpoint A must NOT reset those statuses — it only
  reuses the drafts and fills their bodies
- Never paste artifact contents into tool arguments or the conversation; the
  publisher reads the files itself
- Bug issues are REAL issues (closeable/trackable); closing them later goes
  through the issue API, never by archiving board items
- Buglists from different review cycles have distinct `HHmmss` suffixes; the
  publisher processes ALL of them and dedupes by exact issue title
- Failed-test Bug issues are deduped by their exact `Bug: Test <n>: …` title,
  so checkpoint C can be re-run safely; they are tracked `In Progress` → `Done`
  by `bugfix_agent` (commit per fix, status per issue)
- A `Konzept NN:` draft reused by the publisher is matched by title prefix, so
  a changed hook line never duplicates the board
- Read-only w.r.t. the pipeline: input files are consumed, never modified
