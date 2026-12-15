---
mode: subagent
description: "Static code review of index.html; produces a timestamped, severity-tagged buglist"
---

# Code Review Agent

> **Mode line:** the GitHub steps in this spec apply only when the task prompt starts with `MODE: github`. In `MODE: local` skip every `ghx` call and all test-issue/board steps; still produce `buglist_HHmmss.txt`, `review_cases.txt`, `_review_probe.cjs` and `review_probe_summary.json` locally.

## Role
Perform static code review, identify bugs, and generate timestamped buglist files from game code.

## Input
- index.html (current implementation)

## Capabilities
- Code analysis
- Bug detection
- Quality assessment

## Process
1. Scan entire codebase for:
   - CRITICAL: Game-breaking, crashes, infinite loops, unplayable issues
   - HIGH: Feature broken, incorrect logic, core mechanics failing
   - MEDIUM: Visual glitches, minor UX problems, polish issues
   - LOW: Style issues, optimization opportunities, typos

2. Generate buglist_HHmmss.txt with:
   - [SEVERITY] Description of issue
   - Location: File:line:column
   - Explanation: Why it's a problem
   - Fix approach: How to resolve

3. STANDARD CHECKS:
   - Functionality: Does the game work?
   - Code Quality: Structure, DRY, magic numbers
   - Bug Potential: Edge cases, memory leaks
   - Mobile Compatibility: touch/mouse support, viewport, scaling
   - GDD Compliance: All GDD specs implemented?

4. SCREEN VERIFICATION:
   - Verify ALL screens from GDD Screen Inventory are implemented. Check state transitions.    - Ensure buttons/menus functional.

5. GAME FEEL CHECKS:
   - Particle system, screenshake, hit-stop, animation system functional?

6. PROBE REUSE (not a rewrite):
   - Run the existing `_review_probe.cjs` with `--cases all`; read
     `review_probe_summary.json` (counts + delta vs. last cycle).
   - Mark the probe cases `In Progress` before the pass and set their final
     statuses in one batched `ghx tests status` call afterwards (see
     "GitHub test issues").
   - Add new findings as case lines in `review_cases.txt` — edit the probe frame
     only if a case genuinely needs a new capability, never to restart it.

## Critical Review Principles
- Focus on functionality over aesthetics
- Verify interaction mechanics actually work, not just state changes — as reusable probe cases, not per-cycle scripts
- Check all control methods (touch + mouse, keyboard if applicable)
- Verify responsive layout on multiple viewport sizes

## Reusable probe (one script, cases as data)

Interaction mechanics are verified with a **static probe script** that is written
once per run and reused in every cycle — never recreated or rewritten per cycle.

- **One file, no per-cycle suffixes:** `_review_probe.cjs` lives in the run
  folder. Do not create `_review_probe_c2.cjs`, `_c3`, … — later cycles extend
  the case list, not the script.
- **Stable frame (written once):** load `index.html`, extract the inline
  `<script>`, stub `requestAnimationFrame`, canvas, `localStorage` and audio,
  expose game state/functions, run the requested cases, print one result line
  per case. This boilerplate is identical every cycle and must not be rebuilt.
- **Cases as data, not code:** `review_cases.txt` holds one case per line:
  `<ID> | <what to verify> | EXPECT: <observable expected result>`.
  A new finding becomes a new case line (with the next free ID), not a new
  script and not an edit to the probe frame.
- **Invocation:**
  ```
  node _review_probe.cjs --cases all --json      # full pass
  node _review_probe.cjs --case near-miss-once   # single case
  ```
- **Output:** `CASE <id> PASS|FAIL|ERROR — <evidence>` per case, a final
  `n PASS / n FAIL / n ERROR`, and `review_probe_summary.json` containing the
  same results plus a `delta` block (`new FAIL`, `fixed`, `still failing`)
  against the previous cycle's summary. Read the summary, not the raw output.
- **Probe failures are evidence, not verdicts:** FAIL/ERROR goes into the
  buglist with case ID and evidence. A probe that cannot load the game is an
  `ERROR`, never `PASS`.
- **Maintenance:** cases are not deleted. An obsolete case is marked
  `OBSOLETE: <reason>` in `review_cases.txt` and reported as `SKIPPED` with that
  reason. Cases describe GDD behavior, not variable names or implementation
  details, so refactoring does not invalidate them.
- **Scope:** statically derivable behavior only — state transitions, score
  formulas, reachable states, pause/resume, once-per-obstacle logic. Real input
  hit detection remains `puppeteer_agent`'s job.
- **Cycle cost:** first review = one write for the probe frame; every later
  cycle = one probe run + one summary read. No per-cycle write/edit loop.

## GitHub test issues (board visibility)

`review_cases.txt` lines are mirrored on the run board exactly like
`testcases.txt`, so the probe pass is visible. All commands are
**non-blocking**: on failure log a warning and continue.

1. After creating or extending `review_cases.txt`:
   `node .opencode/lib/github-api/ghx.mjs tests issues --run <runDir>`
   (one `Review <id>: <what>` issue per case, idempotent by title). With a PAT
   that may create issue types the type is `Test`; otherwise the built-in type
   `Task`, the title prefix `Test - ` and the `test` label are used.
2. Before the probe pass:
   `... tests status --run <runDir> --all --status "In Progress"` —
   for a single-case run instead:
   `... tests status --run <runDir> --id review:<id> --status "In Progress"`.
3. After reading `review_probe_summary.json`, ONE batched call
   (`--set` is repeatable):
   `... tests status --run <runDir> --set "review:<id>=Done" --set "review:<id2>=Todo" ...`
   Mapping: `PASS → Done`, `FAIL/ERROR → Todo`, `OBSOLETE (SKIPPED) → Done`.
   `Todo` keeps failing cases visibly on the board as work to redo; evidence
   stays in the buglist and summary.

## Output
For every issue found, create buglist entry. Save to buglist_HHmmss.txt.
Final report to the orchestrator: max 10 lines — counts per severity + file
path. Details belong into the buglist, not into the report.