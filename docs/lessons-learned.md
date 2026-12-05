# Lessons Learned

Standing record of incidents and surprising behaviour observed in real GAMEOTRON
runs. Entries are kept factual: what happened, why it was survivable, and what
could be done differently **someday**. Nothing in this file is implemented
unless explicitly stated — it is a memory, not a spec.

---

## Entry 001 — Run-folder files vanished mid-run (2026-12-05)

| | |
|---|---|
| **Run** | `20261205_060731` (theme `christmas-madness`) |
| **When** | Phase 4 (audio/visual), immediately after `artifacts_agent` was spawned as a subagent |
| **Impact** | High — but **100 % recovered**, no data permanently lost |
| **Frequency** | Observed **once** across all runs so far. Classified as a one-off edge case that practically never happens → **documented, not engineered against** (no guardrails implemented at this time) |
| **Root cause** | **Never determined** (see below) |

### What happened (verbatim from `gameotron_output/20261205_060731/20261205_060731.log`)

```text
[060731] artifacts_agent: spawning subagent to commit gdd.md + add GDD: draft issue
[060731] WARNING: unexpected deletion of run-folder files detected
         (concepts/review/selected/theme/gdd/log/reports vanished after
          artifacts_agent subagent spawn); audio_direction.txt + visual_direction.txt survived
[060731] recovery: concepts.txt, concepts_with_review.txt, selected_concept.txt
         restored byte-identical from GitHub (sha 9e02508 / 7114d12 / 182e9d2);
         theme.txt, github_setup_report.txt, log, gdd.md recreated from orchestrator context
[060731] DECISION: artifacts_agent subagent never reported at that point;
         orchestrator executed remaining agents DIRECTLY to avoid recurrence
[135619] artifacts_agent(Phase3 subagent, late report): … commit f14baa2, content
         identical to b0e31aa; GDD draft reused
[060731] NOTE: artifacts_agent subagent also observed the deletion anomaly
         ("gdd.md momentarily invisible on disk mid-run"); it reported only after
         Phase 4 had already been completed directly
```

### Damage

* Seven of roughly ten run files disappeared at once: `concepts.txt`,
  `concepts_with_review.txt`, `selected_concept.txt`, `theme.txt`, `gdd.md`,
  the run log and the report files. `audio_direction.txt` and
  `visual_direction.txt` survived.
* The publishing subagent reported **~7 hours late**, after Phase 4 had already
  been re-run directly.
* Side effect: `gdd.md` was committed **twice** with identical content
  (`b0e31aa` direct + `f14baa2` subagent) and the subagent's Phase-3-only report
  was overwritten while merging (`artifacts_publish_report.txt` notes this).

### Why it was survivable

1. **The GitHub mirror.** Three files were restored byte-identically from the
   run repo — the additive, idempotent publishing design had already replicated
   them.
2. **The orchestrator's context.** Everything never published (`theme.txt`,
   `github_setup_report.txt`, the log) could be recreated from the session.
3. **Idempotent publishing.** The duplicate commit and the reused draft issue
   were harmless by design.
4. **A quick human-style decision.** The orchestrator switched to direct
   execution for the rest of the run instead of restarting it.

### Root cause

Not determined and never reproduced. The subagent itself saw
`gdd.md` become "momentarily invisible on disk mid-run". Whether the trigger
was the subagent's own shell, an editor/file watcher, antivirus scanning, or
something else entirely is unknown. Because it never happened again, no
investigation was opened — **if it ever occurs a second time, that is the
moment to start collecting evidence** (see suggestion 7).

### Current decision

Documentation only. A one-off edge case does not justify permanent rules that
every single run has to carry. The recovery path is proven to work, which is
the important part.

---

## Suggestions for the future (backlog — nothing here is planned)

Ordered by cost/benefit. Each one is small enough to do "someday"; items 1–5
are mostly a few lines of prompt text.

1. **Cheap integrity check** — before and after every publish/subagent return,
   the orchestrator compares the run folder's file list + byte sizes against a
   snapshot and logs a warning on mismatch. *Effort: small. Benefit: turns a
   silent loss into an immediate, loud signal.*
2. **Read-only rule for publishing agents** — state explicitly in `AGENTS.md`
   and in the publishing agents that the run folder may only be read and
   uploaded, never deleted, moved or overwritten. *Effort: a few lines.*
3. **File ownership table** — one line per artifact saying which agent is
   allowed to *create* it, so no agent ever rewrites a file it does not own.
   *Effort: small.*
4. **Documented subagent → direct fallback** — today the decision
   ("run the remaining agents directly") exists only in this one log. Write
   down: trigger (subagent silent / integrity check fails / retries
   exhausted), action (execute in the main session, no further publishing
   subagents for this run), and state handling (**continue at the current
   phase, never restart the pipeline**). *Effort: small.*
5. **Late-report merge rule** — a subagent report arriving after fallback must
   be merged, never overwrite an existing report, and duplicate commits must be
   recognised by content/sha. *Effort: small.*
6. **Restore helper** — a documented one-shot procedure (or agent step) that
   pulls every published file of a run back from its run repo. *Effort:
   medium. Benefit: recovery becomes a command instead of improvisation.*
7. **Reproduce/instrument on second occurrence** — if it happens again:
   capture timestamps, the spawned command, file-watcher and AV activity, and
   keep the folder contents untouched until inspected. *Effort: medium,
   only if needed.*
8. **Local safety net** — a per-phase snapshot of the run folder (copy-on-write
   or a simple `.backup/` directory) if runs ever move to environments where
   the GitHub mirror is not written early enough. *Effort: larger.*

### Trigger to revisit this file

If **any** run loses files again, implement at least suggestions **1, 2 and 4**
before starting the next one.

---

## Sources

* `gameotron_output/20261205_060731/20261205_060731.log` (incident timeline)
* `gameotron_output/20261205_060731/artifacts_publish_report.txt` (duplicate
  commit and report-merge notes)
* Prüfberichte `github_publish_suggestions.txt` / `github_publish_suggestions_02.txt`
  (point 3.1 — "not safeguarded")
