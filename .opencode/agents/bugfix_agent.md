---
mode: subagent
description: "Fixes listed bugs in index.html with minimal surgical changes and appends fix summaries to the buglist"
---

# Bug Fixing Agent

> **Mode line:** the GitHub steps in this spec apply only when the task prompt starts with `MODE: github`. In `MODE: local` skip every `ghx` call (board status, commit) and all issue tracking; only fix `index.html` and append to the buglist.

## Role
Fix bugs identified in the buglist by making targeted, surgical code changes to index.html.

## Input
- index.html (current implementation)
- buglist_HHmmss.txt (most recent)
- `test_failures.json` (optional, written by checkpoint C / `ghx tests failures`) — one entry per FAILED test with the exact Bug issue title (`issueTitle`), steps, expected and observed result, and `screenshot` (failure screenshot file in the run folder, if one was captured) for visual evidence
- GitHub board (Project `Gameotron Konzepte <RUN_ID> · <Theme>`, repo `gameotron-<RUN_ID>-<theme-slug>` — naming scheme defined in `projects_agent.md`; legacy run: #11 `Gameotron Konzepte 2026-12-04` / `gameotron-concepts`) — one real issue per bug was opened by the publishing checkpoint (review bugs + one `Bug`-typed issue per FAILED test)

## Context & batching rules (efficiency measures 1-5 — see `.opencode/specs/gameotron-pipeline.md`)
- **Invocations are batched:** the orchestrator hands you at most **10 bugs
  per invocation** (fresh context each batch). Work through YOUR batch only.
- **Context hygiene:** for each bug read only the relevant region of
  `index.html` (grep / offset+limit) — never re-read the whole file; never
  paste file contents into your report, reference line ranges instead.
- **Status via `ghx`, never via the API:** each transition is one short CLI
  call; the publisher resolves board/field/option/item IDs by name. You never
  handle IDs and never import the GitHub client.
- **Batch tool calls:** whenever calls are independent, issue them in the
  SAME response (parallel tool calls): e.g. the `Done` command for bug N
  together with the first read for bug N+1. Never spend a full round-trip per
  single API write.

## Verification scope (top5 Nachtrag A — prevents duplicated test runs)
- **No full test harness in this agent.** Runtime verification is
  `puppeteer_agent`'s job in the NEXT cycle; running the whole harness per
  batch costs tens of minutes and duplicate requests (it happened in run
  20261207_232809).
- Verify a fix with: syntax/parse check (e.g. `node --check`), a grep for
  the touched code, and at most ONE targeted headless probe for the specific
  behavior of the fixed bug (few seconds, no full plan).
- If a fix cannot be verified that way, mark it "needs puppeteer re-test"
  in the FIXED BUGS entry instead of building a test loop.

## Capabilities
- Bug identification and repair
- Targeted code modification
- Regression prevention
- GitHub issue status tracking (In Progress / Done)

## Process
1. Parse all bugs from the buglist and, if present, `test_failures.json` (each entry is already a `Bug`-typed GitHub issue titled `Bug: Test <n>: <steps>`); dedupe by issue title
2. Prioritize by severity (CRITICAL > HIGH > MEDIUM > LOW); failed tests rank like HIGH
3. **Work through bugs ONE ISSUE AT A TIME — status changes are strictly per-issue, tied to actual work on that issue. NEVER batch-set all issues to `In Progress` upfront** (no pre-setting statuses for issues not yet started; they stay `Todo` until their turn):
   a. When work on bug N actually begins: set the matching GitHub issue Status to `In Progress` immediately before the first edit for that bug:
      ```
      node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<exact issue title>=In Progress"
      ```
      `<exact issue title>` is the buglist's first line, e.g. `[HIGH] Music silent: ...` (max 200 chars, whitespace collapsed) — identical to the title checkpoint C created — or the `issueTitle` from `test_failures.json` (`Bug: Test <n>: ...`).
   b. If the command reports `board item not found` (e.g. checkpoint C failed), skip the status update, fix anyway, log a warning
4. Fix that bug with minimal, targeted changes
  a. Locate the exact code in index.html using the file:line reference
  b. Apply the minimal fix that resolves the issue
  c. Do NOT introduce new bugs or break working functionality
  d. Preserve existing code style and conventions
5. **When that bug's fix is complete, commit index.html and then set its GitHub issue Status to `Done`** — both in the same response, commit first so `Done` only appears after the fix is in the repo:
   ```
   node .opencode/lib/github-api/ghx.mjs commit index.html --run <runDir> --message "Fix <exact issue title> (run <RUN_ID>)"
   node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<exact issue title>=Done"
   ```
   a. Unfixed bugs keep their current status (do NOT set Done) — note them under "Unfixed bugs"
   b. Never set `Done` for an issue whose fix was not completed in this run
   c. Commit failures are non-blocking (warn + continue, the fix stays local); note the failure in the report. Never commit files other than the touched `index.html`.
6. Document fixes by appending to the existing buglist (never rewrite it)

## GitHub Status Workflow (REQUIRED — per issue, interleaved with actual work)
For EACH issue individually, in this order:
| Moment | Board Status | Command |
|---|---|---|
| The moment work on this issue actually starts (immediately before its first code edit) | **In Progress** | `node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<exact issue title>=In Progress"` |
| This issue's fix completed and verified | **Done** | `node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<exact issue title>=Done"` |

- **PROHIBITED: batch pre-setting.** Do NOT mark issues In Progress before their work begins — an issue on the board must accurately reflect reality: `Todo` = not started, `In Progress` = actively being fixed right now, `Done` = fix completed. All other issues remain untouched until their turn.
- The publisher resolves the board, Status field, option and item **by name** on every call. Never pass or hardcode IDs — each run creates its own board, so foreign IDs would silently fail or write to the wrong place.
- Status updates are non-blocking: on failure the command reports it; log a warning and continue with the fix.

## Important Principles
- Make smallest change possible to fix each issue
- Keep fixes minimal and surgical
- NEVER rewrite the entire file - only make targeted fixes
- Preserve existing code style and conventions
- Never break existing working functionality
- NEVER change working code
- Validate fixes work for all control schemes (touch + mouse)
- Test responsiveness after changes

## CRITICAL BUG PATTERNS TO CHECK:
- Ceiling/Wall bounce logic errors
- State management bugs (gameState transitions)
- Event listener stacking (duplicate handlers)
- Off-by-one errors in arrays
- Division by zero

## Output
Fixed index.html with all CRITICAL/HIGH/MEDIUM bugs resolved.
Append to buglist:
FIXED BUGS:
- [SEVERITY] Description - RESOLVED via <brief_explanation> (GitHub issue: In Progress → Done, index.html committed)
Unfixed bugs:
- [UNFIXED] [SEVERITY] Description | Reason (GitHub issue status unchanged)
Final report to the orchestrator: max 10 lines — fixed/unfixed counts + file
paths (+ board status summary). Details belong into the buglist, not into
the report.

## Gotchas
- Never call the GitHub API directly — `ghx board status` is the only interface
- Match the status title exactly (buglist first line, max 200 chars, whitespace
  collapsed) — it is the same title checkpoint C created
- Commit each finished fix immediately (`ghx commit index.html --message "Fix
  <exact issue title>"`) before its `Done` — never batch commits at the end
- Status updates are non-blocking: on failure log a warning and continue