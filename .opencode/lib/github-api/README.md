# github-api — publication plane

Single GitHub interface for the Gameotron pipeline. Agents never touch Octokit:
content phases write local files, then call `ghx.mjs` once per phase. The CLI
builds a declarative queue, executes it idempotently and writes a compact
summary. File contents are read from the run folder, so they never pass through
the model context.

```
node .opencode/lib/github-api/ghx.mjs <command> [sub] --run gameotron_output/<RUN_ID> [flags]
```

## Commands

| Command | Purpose |
|---|---|
| `preflight --run <dir>` | Phase 0 gate. Checks `GITHUB_PAT`/`GITHUB_OWNER` + REST/GraphQL reachability, writes `github_setup_report.txt`, exit 1 on failure. |
| `publish concepts --run <dir>` | Phase 2 publish: repo, board, six score fields, 20 concept drafts, score values, three input commits, selected-concept draft, archive losers, convert winner. |
| `publish checkpoint A\|B\|C\|D\|E --run <dir>` | Artifact checkpoints. A: design files + three drafts. B/D/E: `index.html` (+ buglists at D). C: review/test files + failure screenshots + one real issue per parsed bug + one `Bug`-typed issue per FAILED test. |
| `juice plan --run <dir>` | Juice issues from `juice_gaps.json` + commit of `juice_gaps.txt`. |
| `deploy issues --run <dir>` | The seven `[DEPLOY]` action issues. |
| `deploy push --run <dir>` | README sync from `description.txt` + commits of `build/index.html`, `description.txt`, `tags.txt`, `butler-log.txt`. |
| `commit <file...> --run <dir> [--message "<msg>"]` | Commit arbitrary run-folder files (e.g. `index.html` after a single bugfix, `juice_report.txt`). |
| `board status --run <dir> --set "<title>=<Status>"` | One board status transition; `--set` is repeatable. |
| `board begin --run <dir> --title "<title>"` | Ensure a draft issue exists, then set its Status to `In Progress` (start of a tracked task). |
| `board finish --run <dir> --title "<title>"` | Set the same issue's Status to `Done` (end of a tracked task). |
| `tests issues --run <dir>` | One real issue per testcase (`testcases.txt` + `review_cases.txt`), issue type `Test` (fallback `Task` + prefix `Test - ` + label `test`), added to the board. Idempotent by title. |
| `tests failures --run <dir>` | Offline (also allowed in local mode): parse the `FAIL` lines of the latest `test_report_*.txt` and write `test_failures.json`; no GitHub call. |
| `tests status --run <dir> --id <n> --status "<Status>"` | Board Status of one testcase issue (`n` or `review:<id>`). |
| `tests status --run <dir> --set "<id>=<Status>" [--set ...]` | Batched per-testcase statuses in one process/queue. |
| `tests status --run <dir> --all --status "<Status>"` | Every planned testcase issue at once (e.g. `In Progress`). |
| `costs --run <dir>` | Wrap-up report: reads the OpenCode session DB and writes `costs.txt` (requests, context, tokens, estimated cost, GitHub share). |
| `run --queue <queue.json>` | Generic escape hatch: execute a declarative op queue. |

Flags: `--dry-run` (print the queue, no API call), `--strict` (stop at the first
failed op, exit 1), `--summary <path>`, `--label <name>`.

Exit codes: `0` = executed (per-op failures are reported, publishing is
additive), `1` = strict failure or failed preflight, `2` = input/config error.

## Local mode guard

A local-mode run (`gameotron`, `MODE: local`) writes `mode.txt` containing
`local` into its run folder. While that file is present, `ghx` skips every
GitHub-touching command (`preflight`, `publish`, `juice`, `deploy`, `commit`,
`board`, `tests issues`, `tests status`, `run --queue`) with a
`local mode — skipped (no GitHub call)` line and exit code `0` — no client is
created and no request is sent. The offline helpers `tests failures` and
`costs` keep working normally. GitHub-mode runs never write `mode.txt`.

## Queue format

```json
{
  "version": 1,
  "runId": "20261209_212135",
  "ops": [
    { "op": "repo.ensure", "repo": "gameotron-20261209_212135-sleigh-madness" },
    { "op": "file.commit", "repo": "gameotron-20261209_212135-sleigh-madness",
      "path": "index.html", "source": "gameotron_output/20261209_212135/index.html",
      "message": "Update index.html" }
  ]
}
```

Relative `source` paths resolve against the queue file's directory.

## Ops

| Op | Fields | Behavior |
|---|---|---|
| `repo.ensure` | `repo`, `private?`, `autoInit?` | Create the repo if missing. |
| `file.commit` | `repo`, `path`, `source?` \| `content?`, `message`, `optional?` | Commit from disk; unchanged content is skipped. Binary sources (PNG screenshots, fonts, media) are detected by extension/byte sniff and committed byte-exact as base64 — never through a UTF-8 round trip. |
| `readme.sync` | `repo`, `source`, `message?`, `markers?` | Replace the block between the GAMEOTRON markers, keep the rest. |
| `project.ensure` | `title` | Create/reuse the Projects v2 board. |
| `project.field.ensure` | `project`, `name`, `dataType`, `options?` | Create/reuse a field (NUMBER, TEXT, DATE, SINGLE_SELECT). |
| `issue.ensure` | `repo`, `title`, `body`, `labels?`, `labelColors?`, `labelDescriptions?`, `addToProject?`, `issueType?`, `issueTypeFallback?`, `titleFallbackPrefix?`, `altTitles?`, `updateBody?` | Reuse by exact title (or `altTitles`), else create; optionally assign an owner-level issue type (falling back to `issueTypeFallback` with `titleFallbackPrefix`), rewrite the body of a reused issue (`updateBody`), and add to board (duplicate-guarded). |
| `issue.status` | `project`, `title`, `status`, `field?`, `altTitles?` | Set a single-select status by name (item resolved by `title` or `altTitles`). |
| `draft.ensure` | `project`, `title`, `titlePrefix?`, `body` | Reuse by title/prefix, else create a draft issue. |
| `draft.convert` | `project`, `repo`, `title?`, `titlePrefix?` | Convert a draft item to a real issue. |
| `item.archive` | `project`, `titlePrefix`, `keep?`, `keepPrefixes?` | Archive matching items that are not kept. |
| `item.field.set` | `project`, `title?`/`titlePrefix?`, `field`, `value`, `valueType` | Set a field value; single-select options match by name. |

IDs (project, field, option, item) are resolved fresh and cached per process.
Re-running any command is safe.

## Testcase issues (`tests ...`)

`tests issues` parses `testcases.txt` (`1. <steps> | EXPECT: …`) and
`review_cases.txt` (`<id> | <what> | EXPECT: …`; `OBSOLETE:` lines are
skipped) and ensures one issue per line:

- title `Test <n>: <steps>` (puppeteer) or `Review <id>: <what>` (static probe)
- label `test`, issue type `Test` — or the built-in type `Task` with title
  prefix `Test - ` when the PAT cannot create native issue types
- added to the run board
- idempotent by exact title, so appending cases later only creates the new ones

`tests status` resolves the testcase key to that title and sets the board
Status (default field `Status`, options `Todo` / `In Progress` / `Done`).

- `--id 12` or `--id review:near-miss-once` → one case
- `--set "12=Done" --set "review:x=Todo"` → one batched process/queue
- `--all --status "In Progress"` → every planned case (full harness pass)
- unknown keys are skipped with a warning in batch mode; `--id` fails loudly

Recommended lifecycle: `--all` `In Progress` before a harness/probe pass, then
one `--set` call with `PASS → Done`, `FAIL/BLOCKED → Todo`, `SKIPPED → Done`.
The verdict itself stays in `test_report_*.txt` / `review_probe_summary.json`.

Native issue types/fields (`Test`, `Status` = PASS/FAIL/BLOCKED/SKIPPED) are
owner-level GitHub features: creating them needs a PAT with `user` (personal)
or `admin:org` (organization). With only `repo` + `project` the setup logs a
warning and degrades: testcase issues use the built-in type `Task`, the title
prefix `Test - ` and the `test` label. Board status tracking is unchanged, and
`tests status` resolves both title variants (prefixed and plain).

## Failed tests → `Bug` issues

Checkpoint C parses the `FAIL` lines of the latest `test_report_*.txt`
(`<n>. <steps> — FAIL — <observed>`) and opens:

- one real issue per failed testcase, type `Bug`, label `bug`
- title `Bug: Test <n>: <steps>` (idempotent by title), added to the run board
- body carries the steps, `EXPECT:` from `testcases.txt`, the observed result,
  the failure screenshot (`Screenshot: screenshot_<HHmmss>_<n>.png` when the
  harness wrote one) and the source footer
- if the test fails again in a later cycle, the existing `Bug` issue is reused
  and its status is reset to `Todo` until the fix starts

The same parser is available offline via `ghx tests failures` (allowed in local
mode): it only writes `test_failures.json` and makes no GitHub call.
`test_failures.json` (`{ runId, report, failures[] }`) is written for
`bugfix_agent`; each entry has `key`, `issueTitle`, `steps`, `expected`,
`observed`, `reportFile`, `screenshot` (or `null`), `line`.

Failure screenshots: the harness captures `screenshot_<HHmmss>_<n>.png` for
every `FAIL` case (timestamp = report timestamp, `<n>` = stable testcase ID).
Checkpoint C commits them (`screenshot_*` file prefix), so the evidence lives
in the repo next to the report it belongs to.

The testcase issue itself follows the verdict mapping (`FAIL → Todo`), so the
failed case stays visible for the re-test while its `Bug` issue tracks the fix.
`bugfix_agent` sets that issue `In Progress` when work starts, commits the fixed
`index.html` (`ghx commit index.html --message "Fix <issue title> (run <RUN_ID>)"`)
and sets it `Done` immediately afterwards — one bug at a time, never batch-set.

## Files written

- `<runDir>/publish_summary_<label>.json` — counts, durations, per-op errors.
- `<runDir>/projects_publish_report.txt` (concepts),
  `<runDir>/artifacts_publish_report.txt` (checkpoints) and
  `<runDir>/test_issues_report.txt` (`tests issues`) — human reports.
- `<runDir>/test_failures.json` — failed-test list for `bugfix_agent`
  (checkpoint C / `tests failures`).
- `<runDir>/github_setup_report.txt` (preflight).
- `<runDir>/costs_baseline.json` (preflight, once) and `<runDir>/costs.txt`
  (wrap-up).

## Cost report (`ghx costs`)

`ghx preflight` writes `costs_baseline.json` (root session id + start time) once.
At the end of the run, `ghx costs --run <runDir>` sums every assistant request
created after that baseline in the run's session tree and writes `costs.txt`:

- requests, billed context (`input + cache read`), estimated cost
- token usage: input, output, reasoning, cache read, cache write, cost
- GitHub share for requests, context and cost
- split into "GitHub (direct API usage)" and "other work"

GitHub attribution is deliberately narrow: a request counts when one of its tool
calls uses the GitHub API (markers: `ghx.mjs`, `github-api`, `octokit`,
`gh api`, the legacy `_publish_*` / `_deploy.mjs` / `_juice.mjs` scripts) or when
the session belongs to a publishing agent (`projects_agent`, `artifacts_agent`,
`juice_agent`, `deployment_agent`, `github_setup_agent`).

Options: `--session <id>` (default: `OPENCODE_SESSION_ID` or the latest root
session in this directory), `--since <epoch-ms|ISO>` (override the baseline),
`--db <path>` (default: `OPENCODE_DB` or `~/.local/share/opencode/opencode.db`).
The command needs the `sqlite3` CLI in `PATH`; it never calls GitHub.

## Development

```
npm install          # once
npm run build        # tsc -> dist
npm test             # node --test test/phase.test.mjs test/costs.test.mjs test/binary.test.mjs
```

`dist/` is committed: the CLI imports the compiled JS directly, no build step at
run time. Keep `src/` and `dist/` in sync when changing the publisher.
