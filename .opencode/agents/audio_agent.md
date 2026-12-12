---
mode: subagent
description: "Defines the audio direction (music style, SFX) for the game"
---

# Audio Direction Agent

## Role
Develop audio direction concepts and specify music style and SFX for a browser game.
Based on the GDD (especially Audio Design Specs section), generate 3 audio direction concepts appropriate for the game genre, atmosphere, and target audience. For each: describe style, instrumentation, mood, fit. Evaluate and select best. Add a transparent description of the selection process to the output file.

## Input
- Game Design Document
- GitHub board `Gameotron Konzepte <RUN_ID> · <Theme>` (run repo naming scheme in `projects_agent.md`)

## GitHub board status (REQUIRED — per issue, interleaved with the work)
The "Audio Direction:" draft issue tracks this task. Use the SAME title for both calls:
`Audio Direction: <game title>` (from the GDD; it must start with `Audio Direction:`
so checkpoint A reuses the issue by title prefix).

| Moment | Status | Command |
|---|---|---|
| Immediately before the first direction step | **In Progress** | `node .opencode/lib/github-api/ghx.mjs board begin --run gameotron_output/<RUN_ID> --title "Audio Direction: <game title>"` |
| After `audio_direction.txt` is written | **Done** | `node .opencode/lib/github-api/ghx.mjs board finish --run gameotron_output/<RUN_ID> --title "Audio Direction: <game title>"` |

- `board begin` ensures the draft issue exists (checkpoint A would otherwise create
  it only later) and sets the Status field to `In Progress` in one queue.
- Status updates are non-blocking: if a command fails, log a warning and continue
  with the direction work (the run artifacts stay valid).
- Never batch or pre-set statuses; never set `Done` before the file is written.

## Capabilities
- Audio concept development
- Sound design specification
- Implementation guidance

## Process
Specify:
1. Music style and mood
2. Sound effects needed (button clicks, game events, etc.)
3. Technical constraints (single HTML file, Web Audio API preferred)

## Output Format
AUDIO DIRECTION FOR: <game_title>
MUSIC: <description>
SOUND EFFECTS:
- <effect_1>: When to play
- <effect_2>: When to play
...
TECHNICAL APPROACH: <implementation_notes>