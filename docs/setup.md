# GAMEOTRON — Setup Guide

Everything you need before running the GAMEOTRON pipeline in OpenCode.
Each area has its own file so you can set it up step by step.

| # | What | Guide |
|---|------|-------|
| 1 | OpenCode + repository + agents | this page |
| 2 | GitHub credentials (`GITHUB_PAT`, `GITHUB_OWNER`) and both MCP servers | [docs/setup-github.md](setup-github.md) |
| 3 | Headless browser testing (Puppeteer/Chromium) | [docs/setup-testing.md](setup-testing.md) |
| 4 | itch.io deployment (Butler CLI) | [docs/setup-deployment.md](setup-deployment.md) |

German versions of the original guides are kept in [`docs/de/`](de/)
(`setup-github-variables.md`, `github-projects-concept.md`).

---

## 1. Prerequisites

| Requirement | Needed for | Notes |
|---|---|---|
| **OpenCode V2** (desktop app or CLI) | running the agents | The repo uses the V2 config schema (`https://opencode.ai/config.json`) and V2 agent frontmatter (`mode`, `description`). V1 will not load the agents correctly. |
| **Node.js 20 LTS or newer** | `gh-projects` MCP server, Puppeteer | Check with `node --version`. The server itself is cloned from `https://github.com/EMBLEM-NLP/gh-projects-mcp` and pinned (see [docs/setup-github.md](setup-github.md) D1). |
| **`GH_PROJECTS_SERVER` env var** | locating the `gh-projects` MCP server | points `opencode.jsonc` at `server.mjs` — no path is stored in the repo ([docs/setup-github.md](setup-github.md) D2) |
| **A GitHub account** | Phase 0 preflight, all publishing phases | Free plan is enough. |
| **Git** | cloning this repo, run artifacts | `git --version` |
| **Python or another static file server** (optional) | playing a generated game locally | `index.html` also opens directly in the browser. |
| **Puppeteer / Chromium** | Phase 5 runtime tests | see [docs/setup-testing.md](setup-testing.md) |
| **Butler CLI** | Phase 6 deployment (optional) | see [docs/setup-deployment.md](setup-deployment.md) |

**Not required:** npm packages inside this repository — `.gitignore` blocks
`node_modules`, `package.json`, `package-lock.json` and `bun.lock`. Dependencies
for the MCP server and Puppeteer are installed globally / outside the repo.

### Platform notes

* The documented commands assume **Windows + PowerShell** (`$env:VAR = "…"`,
  paths like `.\butler-windows-amd64\butler.exe`).
* PowerShell does **not** support `&&` — chain with
  `; cmd1; if ($?) { cmd2 }`.
* On macOS/Linux use `export GITHUB_PAT=…` instead of `[Environment]::SetEnvironmentVariable`,
  and set `BUTLER_PATH` to your local butler binary (see
  [docs/setup-deployment.md](setup-deployment.md)).

---

## 2. Install GAMEOTRON

```powershell
git clone https://github.com/gameotron/gameotron.git
cd gameotron
```

Then in OpenCode:

1. **Add Project** → select the cloned `gameotron` folder.
2. Open a **New Session**.
3. Pick any capable chat model (any provider works — no model is mandated).
4. Start the orchestrator:

   ```text
   use @gameotron
   ```

   Other trigger forms (all equivalent):

   ```text
   Use gameotron
   Use gameotron with theme: Space Potato
   Use gameotron with full controls
   Create game with theme: One Way Ticket
   Use gameotron with approval_override
   ```

---

## 3. First run

1. Complete [docs/setup-github.md](setup-github.md) — Phase 0 (`github_setup_agent`)
   **stops the whole pipeline** if `GITHUB_PAT` / `GITHUB_OWNER` or the MCP
   servers are not working.
2. Optional: install Puppeteer/Chromium (otherwise testing is skipped per the
   retry policy) and Butler (otherwise deployment is skipped).
3. Run `use @gameotron` and follow the phase notifications in the chat.

Runs write to `gameotron_output/<YYYYMMDD_HHMMSS>/` with a matching log file.

---

## 4. Troubleshooting

| Symptom | Fix |
|---|---|
| Phase 0 reports `GITHUB_PAT: MISSING` | [docs/setup-github.md](setup-github.md), Part B/C |
| MCP server `github` shows 401 | Token expired or wrong scopes → recreate with `repo` + `project` |
| MCP server `gh-projects` fails to start | `GH_PROJECTS_SERVER` unset/pointing at a missing file, clone or `npm install` incomplete, or Node.js missing → [docs/setup-github.md](setup-github.md) D1–D3 |
| `gh_project_create` fails (owner) | `GITHUB_OWNER` empty/wrong → re-run Part A/C |
| Server not connected in `/mcps` | Reload config (`/reload`) or restart OpenCode |
| Puppeteer cannot launch a browser | [docs/setup-testing.md](setup-testing.md) |
| `butler: command not found` | [docs/setup-deployment.md](setup-deployment.md) |

The full German error table lives in
[`docs/de/setup-github-variables.md`](de/setup-github-variables.md).
