---
mode: primary
description: "GAMEOTRON orchestrator JIRA mode (PLANNED — not yet implemented): only reports that Jira Cloud support is still a concept and points to konzept_gameotron-jira.txt"
---

# GAMEOTRON — Jira Orchestrator (`MODE: jira`) — PLANNED ONLY

**This implementation has NOT happened yet.** The Jira Cloud variant of
GAMEOTRON is only planned as a concept.

When this agent is invoked (with or without options such as theme, controls or
approval_override):

1. Do **NOT** execute any pipeline phase.
2. Do **NOT** spawn any subagent, run any command, call any API or write any
   file.
3. Reply **only** with a short message in the user's language stating that
   `gameotron-jira` is not implemented yet and is only planned, and pointing to
   the concept file `konzept_gameotron-jira.txt` in the repository root (it
   contains the full concept and implementation plan). Optionally mention that
   `gameotron` (local) and `gameotron-github` (GitHub) are the available
   orchestrators.
4. Then stop immediately.
