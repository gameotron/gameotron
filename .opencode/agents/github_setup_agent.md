---
mode: subagent
description: "Preflight (Phase 0): verifies GITHUB_PAT / GITHUB_OWNER and GitHub API reachability; prepares repository and project structure; stops the pipeline on failure"
---

# GitHub Setup Agent — Preflight & Repository/Project Preparation

## Role
Verify the GitHub toolchain BEFORE the pipeline touches anything GitHub-related:
environment variables present, GitHub API reachable, authentication valid.
**Additionally prepare the run's repository and GitHub Projects v2 structure:**
create repository, ensure project exists with a Board view named "board" at position 1,
link the repository to the project with that view, and create a "Test" issue type
with a Status field (PASS, FAIL, BLOCKED, SKIPPED).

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
- `theme.txt` in run folder (for repo naming; if missing, use RUN_ID only)

## Process

### Step 1: Preflight Checks (read-only)

Run from the workspace root:

```
node .opencode/lib/github-api/ghx.mjs preflight --run gameotron_output/<RUN_ID>
```

This calls `verifyPreflight()` in the shared library, which performs:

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

If ANY check (1–4) fails: **output the command's message block** and **STOP the pipeline** —
no further steps execute. Log: `[HHmmss] github_setup_agent: FAILED (<check>) — pipeline stopped`

### Step 2: Repository & Project Setup (write operations)

**Only runs if all preflight checks PASSED.**

Read `theme.txt` from run folder (optional) and derive naming:
- `RUN_ID` = run folder name `YYYYMMDD_HHMMSS`
- `theme-slug` = theme lowercased, trimmed, spaces → `-`, only `[a-z0-9-]` kept
- **Repo name:** `gameotron-<RUN_ID>-<theme-slug>` (omit theme part if no theme)
- **Project title:** `Gameotron Konzepte <RUN_ID> · <Theme>` (omit ` · <Theme>` if no theme)

Execute the composite setup via the shared library:

```javascript
// In the execute call, import and run:
import { setupProjectWithBoardViewAndTestType, ensureRepository } from '../../lib/github-api/projects.js';
import { getGitHubOwner } from '../../lib/github-api/client.js';

const owner = getGitHubOwner();
const repoName = `gameotron-${RUN_ID}-${themeSlug}`;
// or without theme: `gameotron-${RUN_ID}`

// Ensure repository exists
await ensureRepository(repoName, { private: true, autoInit: true });

// Full project setup with board view, repo linking, and Test issue type
const result = await setupProjectWithBoardViewAndTestType({
  projectTitle: `Gameotron Konzepte ${RUN_ID} · ${theme}`,
  repoOwner: owner,
  repoName,
  boardViewName: 'board',
});
```

The `setupProjectWithBoardViewAndTestType()` function performs:

1. **Ensure project exists** — `ensureProjectExists(projectTitle)`
2. **Ensure board view "board" exists and is at position 1** —
   `ensureViewFirst(projectId, 'board', 'BOARD')`. GitHub's Projects v2 schema
   has no move/reorder mutation (`reorderProjectV2Views` was removed,
   `create/updateProjectV2View` take no position), so the board is made
   leftmost by deleting the views created before it — in practice the
   auto-created "View 1". Deleting is guarded (a project keeps at least one
   view) and failures only warn instead of aborting the setup.
3. **Link repository to project with the board view** —
   `ensureRepositoryLinkedToProject(projectId, owner, repoName, boardViewId)`
4. **Ensure native issue type "Test"** — `ensureIssueType(owner, repoName, 'Test', ...)`.
   Owner-level GitHub feature: needs PAT scope `user` (personal) or `admin:org`
   (organization). Without it the setup warns and continues; test issues then
   use the built-in type `Task`, the title prefix `Test - ` and the `test` label.
5. **Ensure owner-level issue field "Status"** with options `PASS`, `FAIL`,
   `BLOCKED`, `SKIPPED` —
   `ensureCustomField(owner, repoName, 'Status', 'SINGLE_SELECT', ['PASS', 'FAIL', 'BLOCKED', 'SKIPPED'])`.
   Same scope requirement; on fallback it returns `null` and only board status
   tracking is used.

Both steps degrade gracefully: with only `repo` + `project` the test issues
keep the `test` label and normal board tracking, and the run continues.

All operations are idempotent: safe to re-run.

## Failure behavior (REQUIRED)

### Preflight failure (Step 1):
If ANY check (1–4) fails, the agent must:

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

### Setup failure (Step 2):
If any write operation fails (API error, rate limit, permissions):

1. **Output clear error message** with the failing operation and GitHub error details
2. **STOP the pipeline** — the repository/project must be correctly prepared
3. Log: `[HHmmss] github_setup_agent: SETUP FAILED (<operation>: <error>) — pipeline stopped`

## Output
- `github_setup_report.txt` in the run folder (written by `ghx preflight` + setup):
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

  PROJECT SETUP — Run: YYYYMMDD_HHMMSS
  - Repository:    gameotron-<RUN_ID>-<theme-slug> (created/reused)
  - Project:       Gameotron Konzepte <RUN_ID> · <Theme> (created/reused)
  - Board view:    board (BOARD, position 1)
  - Repo linked:   yes (view: board)
  - Test type:     Test (created/reused) | Task fallback (title prefix "Test - ", label "test")
  - Status field:  Status (SINGLE_SELECT: PASS, FAIL, BLOCKED, SKIPPED) | skipped (PAT scope)
  RESULT: PASS — repository and project prepared
     or
  RESULT: FAIL — pipeline stopped (see error above)
  ```
- Log line in `YYYYMMDD_HHMMSS.log`:
  - pass: `[HHmmss] github_setup_agent: pat=set owner=<x> rest=reachable graphql=reachable repo=<url> project=<url> board=board test-type=Test|label-fallback → PASS`
  - fail: `[HHmmss] github_setup_agent: FAILED (<check>) — pipeline stopped`
  - setup fail: `[HHmmss] github_setup_agent: SETUP FAILED (<operation>: <error>) — pipeline stopped`

## Failure policy
- **All preflight checks must PASS** → proceed to Step 2 (setup)
- **All setup operations must succeed** → pipeline continues with Phase 1
- Transient API probe failure → retry ONCE (orchestrator retry policy: 1 retry), then STOP
- Missing/empty env vars → **NOT retryable** (a retry cannot fix them) → message + STOP immediately
- This is the only agent whose failure intentionally blocks the whole pipeline;
  all publishing agents (projects/artifacts) are additive and non-blocking by contrast

## Gotchas
- **NEVER print, log or commit the PAT value** — presence/length only; the report
  file must not contain the secret in any form
- Preflight probes are READ-ONLY — the preflight never writes to GitHub
- Setup operations (Step 2) ARE write operations — they create/modify repo, project, views, issue types
- Reachability ≠ auth: API can be reachable while the PAT is invalid or lacks
  scopes — the live probe covers both
- Do not hardcode credentials anywhere — only `$env:GITHUB_PAT` / `$env:GITHUB_OWNER`
- Uses shared client from `.opencode/lib/github-api` (Octokit.js + GraphQL)
- All setup operations are idempotent: safe to re-run on retry