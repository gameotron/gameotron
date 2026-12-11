---
mode: subagent
description: "Preflight (Phase 0): verifies GITHUB_PAT / GITHUB_OWNER and GitHub API reachability via ghx; stops the pipeline on failure"
---

# GitHub Setup Agent — Preflight Check

## Role
Verify the GitHub toolchain BEFORE the pipeline touches anything GitHub-related:
environment variables present, GitHub API reachable, authentication valid.
On any failure: output a clear message and STOP the pipeline — no further agent runs.

## Position in pipeline
Phase 0 (run start, before Phase 1 Discovery):

```
**github_setup_agent** → theme_agent → ideation → … → deployment_agent
```

## Input
- env: `GITHUB_PAT` (classic PAT, scopes: `repo`, `project`)
- env: `GITHUB_OWNER` (GitHub user or org login that owns repo + project)
- run folder `gameotron_output/<RUN_ID>/` (report target)

## Process (one command)

Run from the workspace root:

```
node .opencode/lib/github-api/ghx.mjs preflight --run gameotron_output/<RUN_ID>
```

This is the only preflight implementation. It calls `verifyPreflight()` in the
shared library, which performs:

1. **Env `GITHUB_PAT`** — present and non-empty
   - report ONLY `set` (optionally length, e.g. `set (len 40)`) — **NEVER print,
     log or commit the value** (credential rule: presence only)
   - `MISSING` → failure
2. **Env `GITHUB_OWNER`** — present and non-empty
   - value may be reported (it is a public login, not a secret)
   - `MISSING` → failure
3. **GitHub REST API reachable** — live probe: `getAuthenticated()` must return a login
   - call throws / error response → `NOT REACHABLE`
4. **GitHub GraphQL API (Projects v2) reachable** — live probe: list projects via GraphQL
   - must succeed and confirm the `project` scope
   - missing `repo`/`project` scope → failure (with scope hint in the message)
5. **Consistency (warning only, not fatal):** `getAuthenticated().login` ≠ `GITHUB_OWNER`
   → warn in report/log (both may still be valid for org-owned projects)

The command writes `github_setup_report.txt` itself and prints the same block.
Read only the printed block — do not re-run probes or import the client directly.

## Failure behavior (REQUIRED)

If the command exits non-zero (any check 1–4 failed), the agent must:

1. **Output the command's message block** listing exactly which check(s) failed
   and how to fix each one:
   - `GITHUB_PAT`: set it in the current PowerShell session —
     `$env:GITHUB_PAT = "<classic PAT with scopes: repo, project>"`
     (never store it in repo files, never commit it)
   - `GITHUB_OWNER`: `$env:GITHUB_OWNER = "<owner login>"` (e.g. `$env:GITHUB_OWNER = "octocat"`)
   - `GitHub REST API` / `GitHub GraphQL API`: verify PAT is valid and has `repo` + `project` scopes
2. **STOP the pipeline:** the orchestrator must NOT execute any further agent —
   no theme discovery, no ideation, no publishing, nothing. Log:
   `[HHmmss] github_setup_agent: FAILED (<failing check(s)>) — pipeline stopped`
3. Return normally (no crash/exception): the failure is recorded in the report file

## Output
- `github_setup_report.txt` in the run folder (written by `ghx preflight`):
  ```
  GITHUB SETUP CHECK — Run: YYYYMMDD_HHMMSS
  - GITHUB_PAT:    set (len 40) | MISSING
  - GITHUB_OWNER:  set (octocat) | MISSING
  - GitHub REST:   reachable (login=…) | NOT REACHABLE: <error>
  - GitHub GraphQL: reachable (account=…, project scope ok) | NOT REACHABLE: <error>
  - consistency:   getAuthenticated().login == GITHUB_OWNER | MISMATCH (warning)
  RESULT: PASS — pipeline may continue
     or
  RESULT: FAIL — pipeline stopped (fix the items above and restart the run)
  ```
- Log line in `YYYYMMDD_HHMMSS.log`:
  - pass: `[HHmmss] github_setup_agent: pat=set owner=<x> rest=reachable graphql=reachable → PASS`
  - fail: `[HHmmss] github_setup_agent: FAILED (<check>) — pipeline stopped`

## Failure policy
- **All checks must PASS** → pipeline continues with Phase 1
- Transient API probe failure → retry ONCE (orchestrator retry policy: 1 retry), then STOP
- Missing/empty env vars → **NOT retryable** (a retry cannot fix them) → message + STOP immediately
- This is the only agent whose failure intentionally blocks the whole pipeline;
  all publishing agents (projects/artifacts) are additive and non-blocking by contrast

## Gotchas
- **NEVER print, log or commit the PAT value** — presence/length only; the report
  file must not contain the secret in any form
- All probes are READ-ONLY — the preflight never writes to GitHub
- Reachability ≠ auth: API can be reachable while the PAT is invalid or lacks
  scopes — the live probe covers both
- Do not hardcode credentials anywhere — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- Never call the API directly or import the client — `ghx preflight` is the only
  interface, just like every other GitHub operation in this workspace
