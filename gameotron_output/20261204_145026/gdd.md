# GAME DESIGN DOCUMENT FOR: Heads You Run

> Run: 20261204_145026 | Theme: Coin Flip | Agent: gdd_agent
> Concept: #1 (WINNER, weighted score 5.00 — HOOK 5 / TOUCH 5 / THEME 5)
> Source: selected_concept.txt + concepts.txt + concepts_with_review.txt

---

## 10. Game Overview

| Field | Value |
|---|---|
| **Title** | Heads You Run |
| **Genre** | One-finger arcade endless runner |
| **Theme interpretation** | "Coin Flip" made literal: the coin is not a pickup — every flip *constructs the road ahead*. Heads = solid ground materializes, tails = floor vanishes and you leap to the next platform. |
| **Target audience** | Casual players with 30-second attention spans; mobile-first, streamable |
| **Platform** | Single-file HTML5 browser game (canvas), touch + mouse |
| **Session length** | 20–90 seconds per run |
| **Expert hook** | "Instantly readable premise — the flip literally builds the level." |

---

## 1. CORE LOOP and Level Design

### Core loop (≈ 3-second micro loop)
1. **See** the coin flip ahead of the runner (0.6 s anticipation, coin visible in air).
2. **Tap** (or click) to commit: call heads or tails — or let the default ride.
3. **React**: ground appears under your feet (heads) or the floor rips away and you must already be leaping (tails).
4. **Collect** coins/flow → multiplier climbs → next flip arrives faster.

### Macro loop
Run → accumulate score + reach Zones → die → Near-Miss review + score tally → instant restart (one tap) → beat personal best.

### Level structure — "The Endless Road"
There are no authored levels; the road is **generated per flip**, with linearly escalating parameters by **Zone**:

| Zone | Distance | Flip cadence | Gap width | Speed | New element |
|---|---|---|---|---|---|
| 1 — Learning | 0–400 m | every 6.0 s (generous) | 1.2 units (wide) | 4.0 u/s | — |
| 2 — Flow | 400–900 m | every 4.5 s | 1.6 units | 5.0 u/s | Coins in arcs over gaps |
| 3 — Challenge | 900–1500 m | every 3.5 s | 2.1 units | 6.0 u/s | Crumbling edges (0.5 s after landing) |
| 4 — Chaos | 1500–2200 m | every 2.8 s | 2.6 units | 7.0 u/s | Moving platforms (drift 1.5 u/s) |
| 5 — Mastery | 2200 m+ | every 2.2 s | 3.0 units | 8.0 u/s | Fake flips (coin animation lies 10 % of the time — visual tell: silver glint) |

**Layout description per flip:** the road is a chain of floating platforms (width 6–10 units) separated by gaps. Each flip decides the *next* segment:
- **Heads**: a bridge segment spawns, connected flush to the current platform — safe run-through.
- **Tails**: the current segment ends; a floating platform spawns at gap distance — requires a leap (auto-jump on segment end, player controls *when* to trigger the flip that spawns it).

**Enemy/object placement:** no combat enemies. Hazards are environmental:
- **Void** (bottomless fall → death) — the primary threat.
- **Crumbling tiles** (Zone 3+) — dissolve 0.5 s after landing; visual: cracking + dust.
- **Drifting platforms** (Zone 4+) — translate slowly; landing point matters.
- **Coin nodes** (all zones) — collectible arcs; each coin +25 pts, arc of 5 = +125 combo bonus.

### Juice (per concept + AGENTS.md requirements)
Golden particle bursts on flip, metallic clink on landing, screen shake when tails betrays you, slow-mo coin tumble, streak glow, confetti on Zone entry.

---

## 2. CONTROLS

**One input does everything — tap/click = "call it" (flip now).**

| Input | Smartphone (touch) | PC browser (mouse) |
|---|---|---|
| Flip / jump-commit | `touchstart` anywhere on canvas | `mousedown` anywhere on canvas |
| Track finger (menu scrub) | `touchmove` | `mousemove` |
| Release / cancel | `touchend` | `mouseup` |
| Pause | Pause button (top-right, 48 px min target) | Same + `P`/`Esc` (optional) |
| Menus | Tap buttons | Click buttons |

- **Input zones:** gameplay input zone = full canvas (no precision needed — one-finger friendly). UI buttons ≥ 48×48 px, ≥ 16 px apart.
- **Gestures:** none required beyond tap (swipe reserved for future use; not used).
- **Viewport meta tag required**; canvas scales with `devicePixelRatio`, letterboxed to fit.
- Keyboard (optional, only if "full controls" requested): `Space` = flip, `Esc` = pause. Default build: touch + mouse only.

---

## 3. MECHANICS

### a. Primary / secondary mechanics, win/lose, scoring

**Primary mechanic — The Flip:** tapping triggers a coin flip that generates the next road segment. Heads = bridge, tails = gap+platform. The player chooses *when* to flip (risk timing) but not the outcome (50/50) — the skill is reading the situation and leaping early on tails.

**Secondary mechanics:**
- **Coin collection** — +25 each, arcs of 5 → +125 combo.
- **Streak counter** — consecutive flips survived without a stumble; every 5 streak = ×1 score multiplier step (max ×5).
- **Zone entry** — reaching each new Zone: +500 Zone Bonus + banner.
- **Near-Miss Bonus (+50)** — awarded when a landing misses the platform edge by < 0.3 units and you recover (screen flashes gold, "NEAR MISS!" popup). Rewards risky late flips.

**Win/lose:**
- **Lose:** fall into the void (no platform underfoot when landing).
- **Win:** endless — victory = personal best + Zone milestones (Victory screen shows on new record).

**Scoring:** `score = distance(m) × 1 + coins × 25 + zoneBonuses + nearMissBonuses`, all multiplied by the streak multiplier. Displayed top-left, animated count-up on death.

### b. DIFFICULTY BALANCE — BEGINNER-FRIENDLY & MOTIVATING (REQUIRED)

**Entry barrier (extra easy):**
- Zone 1 auto-flips at a fixed 6.0 s cadence *for the first 5 flips* — the player can simply watch and succeed; first input only changes timing.
- First success (surviving Zone 1's first bridge) is achievable with **zero input** — guaranteed first success **within 15–30 seconds**.
- Controls at start: direct and responsive — input latency < 1 frame (flip applies on `touchstart`, not `touchend`).

**Motivation:**
- **First success experience ≤ 30 s:** first Zone banner at ~20–25 s with +500 and confetti.
- **Near-Miss Bonus (+50):** risky maneuvers (flipping at the last moment) explicitly rewarded; popup + sound every time.
- **Zone Bonus:** +500 per new zone, full-screen banner + palette shift → clear sense of progression.

**Progression (LINEAR, not exponential):**
- Difficulty parameters scale **linearly** per zone (see §1 table: cadence −0.75 s/zone, gap +0.4 units/zone, speed +1.0 u/s/zone).
- **Learning phase** (Zone 1–2): generous gaps, moderate speed, auto-flips.
- **Challenge phase** (Zone 3–5): tighter gaps, more hazard types — never more than ONE new element per zone.
- Death is always attributable to a readable cause (void visible ≥ 1.0 s before commitment).

---

## 4. VISUAL STYLE

- **Style:** flat vector shapes with soft gradients + heavy juice (see `visual_direction.txt` for the selected of 5 concepts — golden coin, deep-sky road).
- **Key elements:** giant floating coin (protagonist-object, ~15 % of screen height), flat platforms with top-edge highlight, void with parallax stars, runner = minimal rounded silhouette with animated legs.
- **Readability first:** heads-bridge = warm gold edge; tails-gap = red shimmer on the doomed segment. Colorblind-safe: shape + color both encode state.
- **Atmospheric effects:** parallax starfield, drifting coin-glint particles, motion streaks at high speed, screen shake on betrayal, vignette pulse on near-miss.
- **HUD:** score (top-left), multiplier chip (top-right), pause button (top-right, 48 px).

---

## 5. AUDIO DIRECTION

- **Music:** upbeat chiptune-electro with a coin-spark motif; intensity layers by Zone (adds percussion per zone).
- **SFX (minimum set):** flip whoosh + coin ring, metallic clink on landing, jackpot jingle on arc-of-5, shatter/whoosh on death, UI tap, near-miss shimmer, zone fanfare, streak escalation blips.
- **Technical:** single HTML file, Web Audio API (oscillator + noise-buffer synthesis, no external assets), master gain + separate music/SFX buses, toggles persist in `localStorage`.
- Full detail: `audio_direction.txt` (audio_agent).

---

## 6. GAME STATES

```
BOOT → TITLE ⇄ HOW_TO_PLAY
         │ Start
         ▼
      PLAYING ⇄ PAUSED ──(Resume)──► PLAYING
         │        └──(Go to Start Menu)──► TITLE
         │ Death
         ▼
      GAME_OVER ──(Restart)──► PLAYING
         └──(Start Menu)──► TITLE
      VICTORY (new record) ──► GAME_OVER flow
SETTINGS reachable from TITLE and PAUSE.
```

State machine rules: exactly one state active; overlays (pause, settings) render above `PLAYING` without stopping the render loop (game logic paused, scene keeps drawing).

---

## 7. USER INTERFACE and Screen Inventory (REQUIRED — 7 screens)

| # | Screen | Contents |
|---|---|---|
| a | **Title Screen** | Game logo "HEADS YOU RUN" (animated coin flip in the O), **Start** button, **How to Play** button, best-score chip, Settings icon |
| b | **Pause Menu** (MUST HAVE) | ▸ **Background music on/off toggle** ▸ **Sound FX on/off toggle** ▸ **How to Play button** (overlay) ▸ **Go back to Start Menu button** ▸ **Resume Game button** |
| c | **How to Play Screen** | Beginner-friendly: "Tap to flip the coin. Heads = road. Tails = jump!" with 2 annotated diagrams, touch/mouse inputs explained, bonus rules (Near-Miss +50, Zone +500) |
| d | **Gameplay Screen** | Main game view: road, coin, runner, HUD (score, multiplier, pause) |
| e | **Settings Screen** | Music toggle, SFX toggle, **Reset data** (confirm dialog), **Credits** |
| f | **Game Over Screen** | Final score, best score, distance/coins/near-misses tally, **Restart**, **Start Menu** |
| g | **Victory Screen** | Shown on new record: "NEW BEST!" + stats (overlays Game Over flow) |

All buttons ≥ 48 px; every toggle shows ON/OFF state (icon + label, not color alone).

---

## 8. MONETIZATION/SCOPE

**FREE-TO-PLAY WITH NO MONETIZATION.** No ads, no purchases, no accounts. Scope: single HTML file, vanilla JS, ≤ 1500 lines, no external assets (all graphics procedural canvas, all audio Web Audio synthesis).

---

## 9. IMPLEMENTATION NOTES

- Single `index.html`: HTML + CSS + JS embedded, vanilla JS only, no frameworks/CDN.
- Canvas 2D, `devicePixelRatio`-aware scaling, fixed timestep (60 Hz logic, rAF render).
- Input: `touchstart/touchmove/touchend` + `mousedown/mousemove/mouseup` on the canvas; `preventDefault` to kill scroll/zoom; `<meta name="viewport">`.
- Deterministic-ish generation: seeded PRNG (mulberry32), seed = run counter for replay/debug.
- State persisted in `localStorage`: `bestScore`, `musicOn`, `sfxOn`, `runs`.
- Performance: object pooling for particles/coins, no per-frame allocation in the loop, cap particles at 300.
- Audio: Web Audio API graph created on first user gesture (autoplay policy).
- Testing targets (for review/puppeteer): 1920×1080, 800×600, 375×667 — touch events must fire on mobile viewport.

---

*Generated by gdd_agent · Run 20261204_145026 · Input: selected_concept.txt (#1 Heads You Run)*
