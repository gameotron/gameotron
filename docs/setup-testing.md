# Setup: runtime testing (Puppeteer / Chromium)

Used by **`puppeteer_agent`** in Phase 5 (runs in parallel with `review_agent`).
If this is not set up, the pipeline retry policy applies (`.opencode/agents/gameotron.md`):
`puppeteer_agent` → 1 retry → **skip testing** and continue the pipeline
(static review by `review_agent` still runs).

---

## Why it is needed

`puppeteer_agent` loads the generated `index.html` in a headless browser,
simulates mouse/touch input at three viewports and captures runtime errors:

| Viewport | Input |
|---|---|
| Desktop 1920×1080 | mouse |
| Desktop-small 800×600 | mouse |
| Mobile 375×667 | touch (`touchstart`/`touchmove`/`touchend`) |

Outputs: `testcases.txt` (auto-generated test plan), `runtime_errors_HHmmss.txt`,
`test_report_HHmmss.txt`.

---

## 1. Prerequisite: Node.js

```powershell
node --version    # 20 LTS or newer recommended
npm --version
```

If missing: <https://nodejs.org> (LTS) or `winget install OpenJS.NodeJS.LTS`.

## 2. Install Puppeteer (outside the repo)

This repository deliberately ignores `package.json` / `node_modules`
(see `.gitignore`), so install Puppeteer in a **separate tooling directory**:

```powershell
$dir = "$env:USERPROFILE\.opencode\tools\puppeteer"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Set-Location $dir
npm init -y
npm install puppeteer
```

`npm install puppeteer` downloads a pinned **Chrome for Testing** build
(~150 MB, network access required on first install).

## 3. Verify the browser launches

```powershell
Set-Location $dir
node -e "require('puppeteer').launch({headless:true}).then(async b=>{console.log('OK', await b.version());await b.close();})"
```

Prints `OK Chrome/…` on success.

---

## Notes and fallbacks

* **Already have Chrome/Edge installed?** Skip the download and point Puppeteer
  at it: `puppeteer.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })`.
  Microsoft Edge works the same way (`msedge.exe`).
* **Offline / CI:** run the install once and cache the Puppeteer cache folder
  (`%LOCALAPPDATA%\puppeteer` on Windows, `~/.cache/puppeteer` on
  macOS/Linux) between runs — otherwise every environment re-downloads Chrome.
* **No browser at all?** Tell the orchestrator to skip testing, or just let the
  retry policy handle it — the pipeline does not abort.
* The agent must never modify `index.html`; it only reads it (plus `gdd.md`) and
  writes `testcases.txt` and the two report files into the run folder.

## Test plan: `testcases.txt` (auto-generated)

There is nothing to prepare here: at the start of every test pass the agent
generates `testcases.txt` itself from `gdd.md` + `index.html`:

```
# SECTION: STANDARD   ← all built-in checks (load, 3 viewports, touch/mouse,
#                         buttons/menus, canvas, console errors, state transitions)
# SECTION: GDD        ← every requirement from the GDD (screens, controls,
#                         mechanics, game states) — spec is the oracle
```

Every line is `<steps> | EXPECT: <expected result>`, every line is executed,
and `test_report_HHmmss.txt` maps the plan 1:1 (PASS / FAIL / BLOCKED /
SKIPPED + `executed n/total`). The plan is pushed to the run's repo together
with the report, so a run's test coverage is always inspectable. Full format
and derivation rules: `puppeteer_agent.md` → „testcases.txt — auto-generated
complete test plan".
