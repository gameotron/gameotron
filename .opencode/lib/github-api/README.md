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
| `publish checkpoint A\|B\|C\|D\|E --run <dir>` | Artifact checkpoints. A: design files + three drafts. B/D/E: `index.html` (+ buglists at D). C: review/test files + one real issue per parsed bug. |
| `juice plan --run <dir>` | Juice issues from `juice_gaps.json` + commit of `juice_gaps.txt`. |
| `deploy issues --run <dir>` | The seven `[DEPLOY]` action issues. |
| `deploy push --run <dir>` | README sync from `description.txt` + commits of `build/index.html`, `description.txt`, `tags.txt`, `butler-log.txt`. |
| `commit <file...> --run <dir>` | Commit arbitrary run-folder files (e.g. `juice_report.txt`). |
| `board status --run <dir> --set "<title>=<Status>"` | One board status transition; `--set` is repeatable. |
| `run --queue <queue.json>` | Generic escape hatch: execute a declarative op queue. |

Flags: `--dry-run` (print the queue, no API call), `--strict` (stop at the first
failed op, exit 1), `--summary <path>`, `--label <name>`.

Exit codes: `0` = executed (per-op failures are reported, publishing is
additive), `1` = strict failure or failed preflight, `2` = input/config error.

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
| `file.commit` | `repo`, `path`, `source?` \| `content?`, `message`, `optional?` | Commit from disk; unchanged content is skipped. |
| `readme.sync` | `repo`, `source`, `message?`, `markers?` | Replace the block between the GAMEOTRON markers, keep the rest. |
| `project.ensure` | `title` | Create/reuse the Projects v2 board. |
| `project.field.ensure` | `project`, `name`, `dataType`, `options?` | Create/reuse a field (NUMBER, TEXT, DATE, SINGLE_SELECT). |
| `issue.ensure` | `repo`, `title`, `body`, `labels?`, `labelColors?`, `addToProject?` | Reuse by exact title, else create; optionally add to board (duplicate-guarded). |
| `issue.status` | `project`, `title`, `status`, `field?` | Set a single-select status by name. |
| `draft.ensure` | `project`, `title`, `titlePrefix?`, `body` | Reuse by title/prefix, else create a draft issue. |
| `draft.convert` | `project`, `repo`, `title?`, `titlePrefix?` | Convert a draft item to a real issue. |
| `item.archive` | `project`, `titlePrefix`, `keep?`, `keepPrefixes?` | Archive matching items that are not kept. |
| `item.field.set` | `project`, `title?`/`titlePrefix?`, `field`, `value`, `valueType` | Set a field value; single-select options match by name. |

IDs (project, field, option, item) are resolved fresh and cached per process.
Re-running any command is safe.

## Files written

- `<runDir>/publish_summary_<label>.json` — counts, durations, per-op errors.
- `<runDir>/projects_publish_report.txt` (concepts) and
  `<runDir>/artifacts_publish_report.txt` (checkpoints) — human reports.
- `<runDir>/github_setup_report.txt` (preflight).

## Development

```
npm install          # once
npm run build        # tsc -> dist
node --test test/phase.test.mjs
```

`dist/` is committed: the CLI imports the compiled JS directly, no build step at
run time. Keep `src/` and `dist/` in sync when changing the publisher.
