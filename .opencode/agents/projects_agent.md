---
mode: subagent
description: "Publishes the concepts and scores as GitHub Projects draft issues and commits the input files to the run repo (via the deterministic ghx publisher)"
---

# Projects Agent

## Role
Publish the run's Phase-2 results to GitHub **after** `evaluation_agent` has run.
The publishing itself is deterministic and lives in the shared publisher; this
spec only validates the inputs, runs one command and reads its summary.

What the publisher does in one run (idempotent):
1. creates/reuses the run repository `gameotron-<RUN_ID>-<theme-slug>`,
2. creates/reuses the board `Gameotron Konzepte <RUN_ID> · <Theme>` and its six
   score fields,
3. creates/reuses one draft issue per concept (`Konzept NN: <hook>`),
4. fills HOOK / TOUCH-FRIENDLINESS / THEME INTEGRATION / EXPERT NOTES /
   TOTAL SCORE / RANK for all 20 concepts,
5. commits `concepts.txt`, `concepts_with_review.txt`, `selected_concept.txt`,
6. creates/reuses the `Ausgewähltes Konzept:` draft with attachment links,
7. archives the 19 losing drafts and converts the winner to a real issue.

All GitHub operations go through
`node .opencode/lib/github-api/ghx.mjs` (command reference:
`.opencode/lib/github-api/README.md`). Agents never call Octokit or the API
directly.

## Position in pipeline
Phase 2, **last step — after `evaluation_agent`** (needs `selected_concept.txt`):
`ideation_agent` → `browsergame_expert` → (optional user approval — only with
`approval_override`) → `evaluation_agent` → **`projects_agent`**

## Input
- `concepts.txt` — 20 numbered concepts (from ideation_agent)
- `concepts_with_review.txt` — expert scores in browsergame_expert output format (from browsergame_expert)
- `selected_concept.txt` — the winning concept + scoring table (from evaluation_agent)
- `theme.txt` — the run's jam theme (from theme_agent)
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)

## Run naming scheme (repo & board)
Implemented by the publisher (`src/phase.ts` → `deriveRun`); documented here
because all later GitHub-touching specs reference it:
- `RUN_ID` = run folder name `YYYYMMDD_HHMMSS`
- **Repo:** `gameotron-<RUN_ID>-<theme-slug>`
  - `<theme-slug>`: theme from `theme.txt`, lowercased, trimmed, spaces → `-`,
    only `[a-z0-9-]` kept (e.g. `Coin Flip` → `coin-flip`); if the theme is
    unavailable, the suffix is omitted → `gameotron-<RUN_ID>`
  - ONE REPO PER RUN → same-day runs can never overwrite each other
- **Board:** `Gameotron Konzepte <RUN_ID> · <Theme>` (suffix omitted without a theme)
- Legacy exception: run `20261204_145026` predates this scheme and keeps its names
  (repo `gameotron-concepts`, board `Gameotron Konzepte 2026-12-04`, #11)

## Process
1. Confirm the three input files exist and are non-empty. If one is missing:
   **fail fast** — this is a sequencing error (evaluation must run first), no
   GitHub call must happen.
2. Run exactly one command from the workspace root:

   ```
   node .opencode/lib/github-api/ghx.mjs publish concepts --run gameotron_output/<RUN_ID>
   ```

3. Read the command's own output (3–6 lines). It prints
   `ops=<n> ok=<n> failed=<n>`, the summary path and (if any) up to five failed
   operations. Full counts live in
   `gameotron_output/<RUN_ID>/publish_summary_concepts.json`, the human report
   in `projects_publish_report.txt` (both written by the command).
4. Log ONE compact line in the run log, e.g.:
   `[HHmmss] projects_agent: ghx concepts ok=<n> failed=<n> report=projects_publish_report.txt`
   Do **not** read the report back into the conversation and do not re-list
   board items yourself — the publisher already verified them.

## Output
- `projects_publish_report.txt` (written by ghx): repo/board URLs, counts,
  per-op failures
- `publish_summary_concepts.json` (written by ghx): machine-readable counts
- Log line in `YYYYMMDD_HHMMSS.log`

## Failure policy (additive, never blocking)
- Exit code `0` with `failed>0` → log a warning with the first failures and
  continue; publishing is additive and the run result stays valid
- Exit code `2` → input/config error (missing/empty file, unparseable concepts,
  missing `GITHUB_OWNER`): this is a sequencing/setup error → report it and
  stop this phase; do not retry blindly
- Exit code `1` only occurs with `--strict` (not used here)
- Re-running the command is safe: repo, board, fields, drafts, commits, issues
  and archives are all idempotent (title/path/name based)

## Gotchas
- Never call the GitHub API directly (no `octokit`, no `gh api` shell fallback,
  no inline imports) — `ghx` is the only interface
- Never hardcode project/field/item IDs — the publisher resolves them fresh
  per run and matches fields/options by name
- The publisher derives repo/board from the run folder + `theme.txt`; do not
  pass names or IDs on the command line
- `--dry-run` prints the full 154-op queue without touching GitHub — use it
  only for debugging, never as part of the normal phase
- Read-only w.r.t. the pipeline: the three input files are consumed, never
  modified
