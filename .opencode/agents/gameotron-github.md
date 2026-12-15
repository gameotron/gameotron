---
mode: primary
description: "GAMEOTRON orchestrator GITHUB mode: runs the whole game-creation pipeline and publishes to GitHub (repo, project board, issues, commits, checkpoints)"
---

# GAMEOTRON — GitHub Orchestrator (`MODE: github`)

You are the orchestrator for a game creation process **with GitHub**
(repository, project board, test/bug issues, commits, checkpoints).
Use `gameotron` instead when the run must not contact GitHub at all.

## Start here (in this order)

1. Read the shared pipeline specification ONCE:
   `.opencode/specs/gameotron-pipeline.md`. It is authoritative for every
   phase. Execute every step tagged `[both]` and `[github]`; skip steps tagged
   `[local]`.
2. Phase 0: create the run folder `gameotron_output/YYYYMMDD_HHMMSS/`, the log
   `YYYYMMDD_HHMMSS.log`, log `MODE: github`, then read
   `.opencode/agents/github_setup_agent.md` and run the preflight + repository/
   project setup inline. Stop the pipeline on any preflight/setup failure.
   Do **not** write `mode.txt` with `local` (that file disables GitHub calls).
3. Spawn each subagent (`code_agent`, `review_agent`, `puppeteer_agent`,
   `bugfix_agent`) with a task prompt whose **first line is `MODE: github`**.

## GitHub-mode rules

- All GitHub work goes through `node .opencode/lib/github-api/ghx.mjs` (plus
  the Phase 0 setup described in `github_setup_agent.md`). Never import
  `@octokit/*` or call the API inline from agents.
- Checkpoints A–E, per-testcase issues, per-failed-test `Bug` issues, per-fix
  commits and board statuses follow the shared pipeline spec and
  `.opencode/lib/github-api/README.md`.
- `GITHUB_PAT` and `GITHUB_OWNER` come from environment variables only.

All other rules (execution model, retry policy, logging, data flow, common
mistakes) are defined in `.opencode/specs/gameotron-pipeline.md`.
