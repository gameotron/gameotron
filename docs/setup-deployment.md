# Setup: deployment to itch.io (Butler CLI)

Used by **`deployment_agent`** in Phase 6 (optional).
Without Butler the retry policy applies: 2 retries → **skip upload** —
the run still finishes and all artifacts stay in the run folder / run repo.

Deployment never starts without an explicit **user confirmation**.

---

## 1. Get the Butler CLI

Butler is itch.io's command line uploader: <https://itch.io/docs/butler/>

| Platform | Download |
|---|---|
| Windows | `https://broth.itch.so/butler/windows-amd64` (zip → folder `butler-windows-amd64`) |
| macOS | `https://broth.itch.so/butler/osx-amd64` |
| Linux | `https://broth.itch.so/butler/linux-amd64` |

Extract the folder into the **workspace root** (next to `README.md`):

```
gameotron/
├── butler-windows-amd64/
│   └── butler.exe
├── README.md
└── …
```

> The Butler binary is **not** part of this repository (it is platform-specific
> and licensed by itch.io) — it is downloaded by you at setup time. Keep the
> extracted folder untracked (do not `git add` it).

## 2. API key

1. itch.io → **Settings → API keys → New API key** → enable *Upload*.
2. Store it as an environment variable (never in a file):

```powershell
[Environment]::SetEnvironmentVariable('BUTLER_API_KEY', '<YOUR_KEY>', 'User')
```

 itch.io credentials always come from `$ITCH_USERNAME` / `$ITCH_PASSWORD` or
 `$BUTLER_API_KEY` — never hardcode them and never store them in the repo.

## 3. Optional: custom butler path

The default location is `.\butler-windows-amd64\butler.exe` (workspace root).
Override it on any platform:

```powershell
[Environment]::SetEnvironmentVariable('BUTLER_PATH', '/usr/local/bin/butler', 'User')
```

`$BUTLER_PATH` wins over the default — this is the supported way to run
deployment on macOS/Linux.

## 4. Verify

```powershell
& ".\butler-windows-amd64\butler.exe" status
```

Expected: your itch.io account, no auth error.

## 5. What the agent does

1. Creates one GitHub issue per action (board status `Todo` → `In Progress` → `Done`).
2. Builds `build/index.html`, `description.txt`, `tags.txt`.
3. **Asks for your confirmation.**
4. Uploads:

```powershell
& ".\butler-windows-amd64\butler.exe" push build/ <username>/<project>:html5
```

5. Writes `butler-log.txt` and pushes all outputs to the run's repo.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `butler: command not found` / cannot be loaded | binary not extracted into the workspace root, or `BUTLER_PATH` wrong |
| 401 / auth error | regenerate the itch.io API key, re-run step 2, restart OpenCode |
| Upload target rejected | target must be `<username>/<project>:html5` — create the project on itch.io first |
| PowerShell blocks the `.exe` | `Unblock-File .\butler-windows-amd64\butler.exe` |
