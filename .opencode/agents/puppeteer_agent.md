---
mode: subagent
description: "Headless-browser runtime testing of index.html at three viewports; produces runtime error and test reports"
---

# Puppeteer Testing Agent

## Role
Run the game in a headless browser using Puppeteer to catch runtime errors that static review cannot detect.

## Input
- index.html (current implementation)
- testcases.txt (OPTIONAL — custom scenarios. Never written by this agent: it is
  placed in the run folder `gameotron_output/<RUN_ID>/` by the user or by the
  orchestrator before Phase 5. If the file does not exist, skip this part and
  log `no custom test cases` — that is not an error.)

## Custom test cases — `testcases.txt` format

Plain UTF-8 text, one test case per line:

```
# comments and blank lines are ignored
Title screen shows Start | EXPECT: Start button visible | EXPECT: no console error
Tap Start then swipe right | EXPECT: gameplay starts, player moves right
Open pause menu, toggle music, resume | EXPECT: music stops and stays off after resume
```

- Format: `<steps> | EXPECT: <expected result>` — steps in plain language
  (screens, buttons, gestures), one or more `| EXPECT:` segments per line.
- Optional leading number (`1. steps | EXPECT: …`) is allowed and only used
  for stable referencing in the report.
- This agent translates each step into concrete click/touch coordinates for the
  current viewport; it does not invent additional cases beyond this file.
- Unknown/unreachable step → mark the case as `BLOCKED` in the report, never
  as `PASS`.

## Capabilities
- Puppeteer browser automation
- Runtime error detection
- Console log capture
- Optional execution of user-supplied scenarios from `testcases.txt`

## Process
1. Set up headless browser with Puppeteer
2. Test at multiple viewports:
   - Desktop: 1920x1080
   - Desktop-small: 800x600
   - Mobile: 375x667
3. Load index.html and simulate interactions:
   - Touch events on mobile viewports
   - Mouse events on desktop viewports
   - Keyboard if "full controls" implemented
4. Monitor for runtime errors
5. Verify mechanics actually work (proper hit detection, state changes, etc.)
6. Verify:
   - Page load without crash
   - All screens render correctly
   - Buttons and menus work
   - Gameplay without console errors
   - Input handling works
   - Canvas renders correctly
7. If `testcases.txt` exists: execute every listed custom scenario in order and
   record PASS / FAIL / BLOCKED per case (a failing or crashing case also goes
   into `runtime_errors_HHmmss.txt`); if it does not exist, log
   `no custom test cases` and continue
8. Write all tests and test results test_report_HHmmss.txt

## Output
runtime_errors_HHmmss.txt with:
- Timestamped console errors
- Timestamped uncaught exceptions
- Failed interaction mechanics
- Viewport-specific issues
- Errors raised while executing custom scenarios (if `testcases.txt` present)
test_report_HHmmss.txt with all tests and their results, including a
`CUSTOM TEST CASES` section (one line per case: `<n>. <steps> — PASS|FAIL|BLOCKED
— <observed result>`), omitted when no `testcases.txt` was supplied