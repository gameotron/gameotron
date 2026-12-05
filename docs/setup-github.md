# Setup: GitHub credentials + MCP servers

Required by **Phase 0 (`github_setup_agent`)** and by every publishing agent
(`projects_agent`, `artifacts_agent`, `bugfix_agent` — see `AGENTS.md`).
Duration: ~15 minutes. Cost: 0 € (GitHub Free is enough).

A step-by-step German version of this guide (with screenshots-level detail)
is available at [`docs/de/setup-github-variables.md`](de/setup-github-variables.md).

---

## Overview — what the variables are for

| Variable | Content | Used by | Why |
|---|---|---|---|
| `GITHUB_PAT` | A GitHub **Personal Access Token** (classic, scopes `repo` + `project`) | MCP server `github` (header `Authorization: Bearer …`) and MCP server `gh-projects` (env `GH_PROJECTS_TOKEN`) | Auth against the GitHub API: create repositories, project boards, draft issues |
| `GITHUB_OWNER` | Your GitHub **username** (login) | `projects_agent` directly | Determines who owns the repo and the project (`gh_project_create` requires `owner` — it is never guessed) |

**Rule:** set variables in the environment only — never write them into the
repository and never paste them into chat. `opencode.jsonc` therefore contains
only `{env:GITHUB_PAT}` placeholders.

---

## Part A — find your `GITHUB_OWNER` (2 minutes)

1. Sign in at **https://github.com**.
2. Avatar (top right) → **Your profile**.
3. The username is shown under the avatar and in the address bar:

   ```
   https://github.com/<YOUR-USERNAME>
                        └── that is GITHUB_OWNER
   ```

---

## Part B — create `GITHUB_PAT` (8 minutes)

Use a **classic** token (fine-grained tokens do not reliably support the
Projects-v2 draft-issue mutations).

1. Avatar → **Settings** → **Developer settings** (bottom of the left nav) →
   **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**.
2. Configure:

   | Field | Value |
   |---|---|
   | **Note** | e.g. `gameotron-agents` (recognizable) |
   | **Expiration** | recommended: **90 days** |
   | **Scopes** | ☑️ **`repo`** (create/read repositories)<br>☑️ **`project`** (create/modify projects + draft issues) |
   | Everything else | leave unchecked (least privilege) |

3. **Generate token** — the value (`ghp_…`) is shown **once**. Copy it
   immediately. Never paste it into chat, a `.md` file, the repo or a shared
   shell history.

> **Token lost or shared by accident?** → **Regenerate** on the token page and
> repeat Part B.

---

## Part C — store the variables permanently (2 minutes)

`$env:GITHUB_PAT = "…"` in an open PowerShell is **not** enough — the value
never reaches already-running processes (including OpenCode). Store them as
**user environment variables**:

```powershell
[Environment]::SetEnvironmentVariable('GITHUB_PAT', '<YOUR_TOKEN>', 'User')
[Environment]::SetEnvironmentVariable('GITHUB_OWNER', '<YOUR_GITHUB_LOGIN>', 'User')
```

Verify in a **new** terminal:

```powershell
$env:GITHUB_PAT      # must show the token (local only — never share it)
$env:GITHUB_OWNER    # must show your login
```

If empty: close the terminal completely and reopen it.

macOS/Linux equivalent:

```bash
export GITHUB_PAT="<YOUR_TOKEN>"          # add to ~/.zshrc or ~/.bashrc
export GITHUB_OWNER="<YOUR_GITHUB_LOGIN>"
```

---

## Part D — MCP servers

`opencode.jsonc` registers two servers:

| Name | Type | Purpose |
|---|---|---|
| `github` | remote (`https://api.githubcopilot.com/mcp/`) | official GitHub MCP — repository operations only |
| `gh-projects` | local (`node …/server.mjs`) | Projects v2: boards, fields, draft issues, labels, issue status |

### D1 — Install the `gh-projects` MCP server

The server is a standalone Node.js script. It is **not** bundled with this
repository, so install it once outside the repo:

```powershell
# 1) pick a stable location outside your clones, e.g.
$dir = "$env:USERPROFILE\.opencode\tools\gh-projects-mcp"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 2) obtain the server (choose ONE of the following, depending on where you got it)
#    a) from the gh-projects-mcp project release/repository:
#        git clone <gh-projects-mcp repository URL> $dir
#    b) or via npm, if the package is published:
#        npm install --prefix $dir gh-projects-mcp
#    c) or copy server.mjs from an existing working installation.
```

> **Open point:** this repository does not yet vendor `server.mjs` and does not
> pin a source URL for it — until that is decided upstream, use option (a)/(c)
> with your own copy of the script. See `github_publish_suggestions_02.txt`,
> item 1.1.

Requirements: **Node.js 20+** (`node --version`).

### D2 — Point `opencode.jsonc` at your install

Open `opencode.jsonc` and replace the path in the `gh-projects` entry with the
location from D1:

```jsonc
"gh-projects": {
  "type": "local",
  "command": ["node", "C:/Users/<YOU>/.opencode/tools/gh-projects-mcp/server.mjs"],
  "environment": { "GH_PROJECTS_TOKEN": "{env:GITHUB_PAT}" }
}
```

Both entries read the token from the environment — never hardcode it.

### D3 — Verify

1. Restart OpenCode (the `{env:…}` placeholders are resolved at process start).
2. Run `/mcps` — both servers must show **connected**.
3. Or ask the agent in the session: it probes `github.get_me()` and
   `gh-projects.gh_auth_status()` / `gh_project_list()` (read-only).

If `gh-projects` reports `spawnSync gh ENOENT`, install the GitHub CLI as a
fallback: `winget install --id GitHub.cli -e` (then reopen the terminal).

---

## Error table

| Symptom | Cause | Fix |
|---|---|---|
| MCP `github` → 401 | token missing/expired/wrong scopes | recreate the token with `repo` + `project` (Part B), repeat C + D3 |
| `Resource not accessible by integration` / 403 on Projects | scope `project` missing | recreate the classic token with `project` |
| `gh_project_create` fails (owner) | `GITHUB_OWNER` empty/wrong | Part A + C |
| server not connected in `/mcps` | config not reloaded | `/reload` or restart OpenCode |
| `gh-projects` fails to start | wrong `command` path / Node missing | Part D1 + D2 |
| `spawnSync gh ENOENT` | GitHub CLI missing (CLI mode) | `winget install GitHub.cli` |

## Security checklist

- [ ] Token only in the environment — **never** in the repository
- [ ] `opencode.jsonc` contains only `{env:GITHUB_PAT}` placeholders
- [ ] Token never pasted into chat, issues or tickets
- [ ] Expiry date tracked (90 days recommended) → repeat Part B when it lapses
- [ ] Suspected leak → **Regenerate** immediately on the token page
