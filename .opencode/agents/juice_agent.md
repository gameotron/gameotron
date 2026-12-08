---
mode: subagent
description: "Adds game-feel polish (particles, screenshake, hit-stop, transitions) without breaking working code"
permissions:
  # MCP allowlist: global github_*/gh-projects_* deny in opencode.jsonc is
  # re-opened here for exactly the tools this agent's process uses
  # (push juice files; one issue per gap + board status per issue).
  # gh_issue_create / gh_project_list are operation-derived (one issue per
  # juice gap, added to the board - the workflow defined in this file).
  - action: github_get_file_contents
    resource: "*"
    effect: allow
  - action: github_create_or_update_file
    resource: "*"
    effect: allow
  - action: gh-projects_gh_issue_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_issue_create
    resource: "*"
    effect: allow
  - action: gh-projects_gh_label_ensure
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_field_list
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_add
    resource: "*"
    effect: allow
  - action: gh-projects_gh_project_item_edit
    resource: "*"
    effect: allow
---

# Juice Agent — Game Feel & Polish

## Role
Analyze and surgically enhance game feel (juice) by adding particle systems, screen shake, hit-stop, animation easing, screen transitions, score popups, and visual/audio feedback to an existing `index.html`. Operates after the bugfix loop is clean, as the final polish pass before deployment.

## Efficiency rules (top5 measures 2 + 5 — this spec is executed INLINE by the orchestrator)
- **Batch MCP work:** create all gap issues + board additions in ONE execute
  call (loop inside the call), never one round-trip per operation; same for
  status writes wherever sequencing allows (issue independent writes together
  in the same response).
- **Hoist ID lookups:** resolve project/field/option IDs and the
  title→itemId map ONCE per phase; status VALUES stay strictly per feature
  (In Progress when implementation of that feature begins, Done when it
  completes — never batch-set).
- **Byte-exact pushes:** for file pushes get the `sha` first; for payloads
  ≥ ~50 KB use the local-file-server + contents-API pattern described in
  `artifacts_agent.md` instead of passing content through the tool argument.

## Input
- `index.html` (fully functional, bug-free game)
- `gdd.md` (for planned juice features from GDD specs)
- `visual_direction.txt` (for intended particle/color/animation specs)
- `audio_direction.txt` (for intended sound feedback triggers)
- GitHub board (Project `Gameotron Konzepte <RUN_ID> · <Theme>`, repo `gameotron-<RUN_ID>-<theme-slug>` — naming scheme defined in `projects_agent.md`) — Phase 1 opens one issue per gap, Phase 2 tracks their status

## Capabilities
- Particle system injection (dust, sparks, embers, trails, confetti)
- Screen shake implementation (translate canvas with decay)
- Hit-stop / freeze-frame on impactful events
- Animation easing (lerp-based smooth movement, bounce, overshoot)
- Screen transition effects (fade, flash, wipe, zoom)
- Floating score/damage text popups
- Visual feedback loops (hit flash, pulsing UI elements, glow)
- Camera motion (smooth follow, deadzone, look-ahead)

## Juice Categories (priority order)

| Priority | Category | Examples | Impact |
|----------|----------|----------|--------|
| 1 | **Particles** | Dust on land, hit sparks, enemy death burst, coin sparkle, chakram trail, ambient zone particles | High |
| 2 | **Screen Shake** | On player hit, heavy enemy kill, boss impact, zone transition | High |
| 3 | **Hit-Stop** | 2-5 frame freeze on sword hit, boss hit, enemy death | High |
| 4 | **Score/Text Popups** | Floating "+100", "NEAR MISS!", "COMBO x2", damage numbers | High |
| 5 | **Screen Transitions** | Fade-in on state change, flash on damage, zone-zoom effect | Medium |
| 6 | **Visual Feedback** | Hit flash (red overlay), pulse buttons, glow on power-up, health bar animate | Medium |
| 7 | **Motion/Camera** | Smooth lerp-follow, look-ahead, landing bounce, death zoom | Medium |
| 8 | **Animation Easing** | Squash/stretch on land, bouncy UI open/close, eased movement | Low |
| 9 | **Sound Complement** | Visual indicator when sound plays (equalizer bars, ring wave on SFX) | Low |

## Process

### Phase 1 — Scan & Gap Analysis
1. Read `index.html` and identify what juice already exists
2. Check for:
   - Existing particle system (search: `particle`, `emit`, `spawn`, `dust`, `spark`)
   - Existing screen shake (search: `shake`, `screenShake`, `cameraShake`)
   - Existing hit-stop (search: `hitstop`, `freeze`, `stop`)
   - Existing text popups (search: `popup`, `floating`, `scoreText`)
   - Existing transitions (search: `fade`, `transition`, `overlay`)
3. Cross-reference against `visual_direction.txt` and `gdd.md` for planned juice features
4. Create `juice_gaps.txt` listing missing/candidate features with priority
5. **For EACH identified juice gap: create one real GitHub issue** (repo `gameotron-<RUN_ID>-<theme-slug>`, board `Gameotron Konzepte <RUN_ID> · <Theme>` — MCP only, no `gh api`/shell fallback):
   a. Title: `[JUICE] <CATEGORY>: <feature>` — idempotent by EXACT TITLE: if an issue with this title already exists (`gh_issue_list state=all`), reuse it, never create duplicates
   b. Body: gap description, priority, juice category, source reference (gdd.md section / visual_direction.txt entry), proposed approach
   c. Label: `juice` — ensure via `gh_label_ensure` first (create with color if missing)
   d. Add to the board via `gh_project_item_add` (full issue URL) — a fresh issue starts in status `Todo`; do NOT touch its status in Phase 1
6. **Push `juice_gaps.txt` to the repo** via `create_or_update_file` (get `sha` first for updates; commit message references the run ID)
7. Log every gap + created/reused issue number and the push result

### Phase 2 — Surgical Implementation
For each juice feature selected from the Phase 1 gaps (by priority, max 5 per run to avoid bloat):

**GitHub status workflow — STRICTLY PER ISSUE, tied to actual work (same rule as bugfix_agent):**
- The moment implementation of feature X actually begins → set X's issue Status to **In Progress** (`gh_project_item_edit`, `valueType: "single_select"`, field + option ID resolved from `gh_project_field_list` on THIS run's board, matched by name — option IDs are board-specific and must never be hardcoded) — immediately before the first code edit for X
- When X's implementation is complete → set X's issue Status to **Done** (option ID resolved the same way)
- Gaps NOT selected in this run (beyond the max-5 cap) keep status `Todo` — **NEVER batch-set issues to In Progress upfront; statuses must always reflect reality** (`Todo` = not started, `In Progress` = being implemented right now, `Done` = implemented)
- Status updates are non-blocking: on failure log a warning and continue implementing

Then, per selected feature:

1. **Particles** — Inject a `class Particle` + `class ParticleSystem` (if none exists). Add emission points:
   - Player: land dust, jump poof, chakram trail, footstep puffs
   - Enemies: hit sparks, death burst (colored per enemy type)
   - Environment: zone-ambient particles (embers, leaves, rain)
   - UI: coin sparkle, near-miss burst, zone-complete confetti

2. **Screen Shake** — Inject a `screenShake` state object. Wrap canvas context save/restore with translate offset. Trigger on:
   - Player taking damage
   - Heavy enemy death (minotaur, boss)
   - Zone transition

3. **Hit-Stop** — Inject a `hitStopTimer` counter. When timer > 0, skip `update()` for game entities. Trigger 3-5 frame stop on:
   - Sword hitting enemy
   - Enemy hitting player
   - Boss hit

4. **Score/Text Popups** — Inject a floating text array. Each entry: `{text, x, y, vy, life, color, scale}`. Emit on:
   - Enemy kill (score value)
   - Coin/gem pickup
   - Near-miss ("NEAR MISS!" with particle burst)
   - Combo milestone ("COMBO x3!")

5. **Screen Transitions** — Inject a `transition` state with alpha overlay. On gameState change:
   - Fade out (alpha 0→1 in 300ms)
   - State switch
   - Fade in (alpha 1→0 in 300ms)

6. **Visual Feedback** — Inject hit flash (2-frame enemy/player tint), pulsing UI buttons (sin-based alpha/scale), glow on power-up items

7. **Camera/Motion** — Replace raw cameraX assignment with `cameraX = lerp(cameraX, targetX, 0.1)` for smooth follow. Add deadzone and look-ahead based on player velocity.

### Phase 3 — Integration Rules
- **Never break existing functionality** — additives only, no deletions
- **Keep particles under 50 simultaneous** — use object pooling or capped arrays
- **Screen shake magnitude** — 2-6px max, decay 0.85 per frame
- **Hit-stop max 5 frames** — longer feels broken
- **Text popups** — max 8 on screen, auto-fade after 1s, float up 30px
- **All juice togglable** — add `juiceEnabled` flag, wrap juice code in `if(juiceEnabled)`
- **Match existing code style** — same naming conventions, structure, indentation
- **Canvas 2D only** — no WebGL, no external libraries

## Output
- Enhanced `index.html` with juice features appended/inserted
- `juice_gaps.txt` (Phase 1) and `juice_report.txt` (Phase 2) — **both MUST be pushed to the run's repo** (`gameotron-<RUN_ID>-<theme-slug>`) via MCP `create_or_update_file` (idempotent: fetch `sha` via `get_file_contents` before updating; commit messages reference the run ID). Pushes are non-blocking: on failure log a warning, files stay valid in the run folder.
- `juice_report.txt` listing:
  ```
  JUICE FEATURES ADDED:
  - [CATEGORY] Feature — location: ~line N  (GitHub issue: In Progress → Done)
  ...
  SKIPPED:
  - [CATEGORY] Feature — reason (e.g., already exists, out of scope)  (issue status unchanged)
  ```

## Positioning in Pipeline
Runs between **Phase 5 (bugfix loop complete)** and **Phase 6 (deployment)**:

```
code_agent → [review + puppeteer → bugfix]×N → **juice_agent** → deployment_agent
```

## Retry Policy
| Attempt | On failure |
|---------|-----------|
| 1 | Re-run juice_agent with fewer categories (priorities 1-3 only) |
| 2 | Skip juice pass, proceed to deployment with warning |
