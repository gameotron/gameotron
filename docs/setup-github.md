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

The server is a standalone Node.js project, **MIT-licensed**, maintained
upstream at **`https://github.com/EMBLEM-NLP/gh-projects-mcp`**. It is
**not** bundled with this repository and it is **not published on npm**
(`npm install gh-projects-mcp` → 404), so you clone it once, outside your
Gameotron clones:

```powershell
# 1) pick a stable location outside your clones, e.g.
$dir = "$env:USERPROFILE\.opencode\tools\gh-projects-mcp"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 2) clone and PIN the version (do not track main — pinning keeps runs reproducible)
git clone https://github.com/EMBLEM-NLP/gh-projects-mcp.git $dir
git -C $dir checkout v1.9.0        # pin: fixed tag instead of "latest"

# 3) install its dependencies (Node >= 18; Node 20 LTS recommended)
Set-Location $dir
npm install
```

macOS/Linux:

```bash
dir="$HOME/.opencode/tools/gh-projects-mcp"
mkdir -p "$dir"
git clone https://github.com/EMBLEM-NLP/gh-projects-mcp.git "$dir"
git -C "$dir" checkout v1.9.0
cd "$dir" && npm install
```

> **Note — Playwright:** `npm install` also pulls `playwright`, which may
> download a browser on first install. If you want to skip that (the server
> only needs it for its optional Edge/CDP fallback), run
> `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install`.

> **Upgrading:** re-run the two steps with a newer tag when you want to move —
> do not silently float on `main`; a changed upstream must never break a run.

Requirements: **Git** and **Node.js 20 LTS or newer** (`node --version`).

### D2 — Point OpenCode at your install (environment variable)

`opencode.jsonc` does **not** contain a path. It reads the location from the
environment variable `GH_PROJECTS_SERVER`:

```jsonc
"gh-projects": {
  "type": "local",
  "command": ["node", "{env:GH_PROJECTS_SERVER}"],
  "environment": { "GH_PROJECTS_TOKEN": "{env:GITHUB_PAT}" }
}
```

Set it as a **user environment variable** (same procedure as Part C):

```powershell
# Windows / PowerShell — path must point at server.mjs
[Environment]::SetEnvironmentVariable('GH_PROJECTS_SERVER',
    "$env:USERPROFILE\.opencode\tools\gh-projects-mcp\server.mjs".Replace('\','/'), 'User')
```

```bash
# macOS/Linux — add to ~/.zshrc or ~/.bashrc
export GH_PROJECTS_SERVER="$HOME/.opencode/tools/gh-projects-mcp/server.mjs"
```

Verify in a **new** terminal: `$env:GH_PROJECTS_SERVER` must show the path.

**If the variable is missing:** OpenCode replaces `{env:…}` with an empty
string, the server cannot start, and Phase 0 reports
`MCP gh-projects: NOT REACHABLE` and stops the pipeline — the failure is loud,
never silent.

Both entries read tokens/paths from the environment — never hardcode them in
the repository.

### D3 — Verify

1. Confirm the variable in a **new** terminal: `$env:GH_PROJECTS_SERVER` must
   show the path to `server.mjs` from D1.
2. Restart OpenCode — `{env:…}` placeholders are resolved from the process
   environment, so an already-running instance does not pick up a variable you
   just set.
3. Run `/mcps` — both servers must show **connected**.
4. Or ask the agent in the session: it probes `github.get_me()` and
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
| Phase 0 reports `MCP gh-projects: NOT REACHABLE` | `GH_PROJECTS_SERVER` unset (→ empty command), or the file does not exist | Part D1 + D2, then D3 |
| `gh-projects` fails to start / `Cannot find module` | clone or `npm install` in D1 incomplete, wrong path in `GH_PROJECTS_SERVER` | Part D1 (clone + `git checkout v1.9.0` + `npm install`), re-check D2 |
| server not connected in `/mcps` | config not reloaded | `/reload` or restart OpenCode |
| `spawnSync gh ENOENT` | GitHub CLI missing (CLI mode) | `winget install GitHub.cli` |

## Security checklist

- [ ] Token only in the environment — **never** in the repository
- [ ] `opencode.jsonc` contains only `{env:…}` placeholders (`GITHUB_PAT`,
      `GH_PROJECTS_SERVER`) — no token, no machine path
- [ ] Token never pasted into chat, issues or tickets
- [ ] Expiry date tracked (90 days recommended) → repeat Part B when it lapses
- [ ] Suspected leak → **Regenerate** immediately on the token page
