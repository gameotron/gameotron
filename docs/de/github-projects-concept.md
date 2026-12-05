# Konzept: Veröffentlichung der 20 Ideation-Konzepte als Draft Issues in einem GitHub Projects Board

> **Status:** Spezifikation — **umgesetzt** (Agenten-Datei, Orchestrator, AGENTS.md, MCP-Setup;
> Live-Verifikation des vollen Pfads abgeschlossen: 2026-12-04, 6 Felder × 120 Werte,
> Selected-Draft mit Anhang)
> **Namensschema (2026-12-05):** Repo und Board sind ab jetzt pro Run eindeutig —
> Repo `gameotron-<RUN_ID>-<theme-slug>`, Board `Gameotron Konzepte <RUN_ID> · <Theme>`
> (mehrere Läufe pro Tag möglich, Thema als Hinweis; Details in `projects_agent.md`
> bzw. AGENTS.md „Run naming scheme"). Der Live-Run `20261204_145026` behält
> historisch seine alten Namen (`gameotron-concepts`, Board #11).
> **Betrifft:** den Agenten `projects_agent` (`.opencode/agents/projects_agent.md`,
> Einbindung als letzter Schritt von Phase 2)
> **Stand:** 2026-12-04 (Recherche + Implementierung)

---

## 1. Zielsetzung

Ein **separater, neuer Agent (`projects_agent`)** veröffentlicht die Ergebnisse des
Ideation-Blocks **nach `evaluation_agent`** im **GitHub Projects (v2) Board**:

1. die 20 Vorschläge aus `concepts.txt` einzeln als **Draft Issues**,
2. die **Experten-Felder** im Format des `browsergame_expert`-Outputs
   (`HOOK`, `TOUCH-FRIENDLINESS`, `THEME INTEGRATION` als NUMBER, `EXPERT NOTES`
   als TEXT) auf dem Board anlegen und aus `concepts_with_review.txt` befüllen,
   sowie die Felder **`TOTAL SCORE`** und **`RANK`** (beide NUMBER) aus der
   Scoring-Tabelle in `selected_concept.txt` — für alle 20 Konzepte befüllt,
3. ein abschließendes Draft Issue mit dem Inhalt von `selected_concept.txt`
   samt **Datei-Anhängen** (alle drei Input-Dateien `selected_concept.txt`,
   `concepts.txt`, `concepts_with_review.txt` werden ins Run-Repo `gameotron-<RUN_ID>-<theme-slug>`
   committet und im Draft verlinkt — die GitHub-API kennt kein
   Issue-Attachment-Upload),
4. das Board auf den Gewinner verdichten: die **19 Verlierer-Drafts**
   (`Konzept NN:` außer dem Gewinner) werden **archiviert**, der
   **Gewinner-Draft wird per „Convert to issue" in ein echtes Issue** in
   das Run-Repo `gameotron-<RUN_ID>-<theme-slug>` konvertiert (Felder bleiben erhalten); der
   `Ausgewähltes Konzept:`-Draft bleibt Draft.

Alles vollständig über **MCP-Server**, ohne manuelle Zwischenschritte, ohne Kosten
(**GitHub Free Plan**), und **automatisch anlegend**: weder Repository noch Project
müssen vorhanden sein.

Trennung der Verantwortlichkeiten:
- `ideation_agent`, `browsergame_expert`, `evaluation_agent` bleiben unverändert
  (Kreativität / Review / Auswahl).
- `projects_agent` ist rein technisch: drei Input-Dateien → GitHub Board → Report-Datei.
- Der Publish-Vorgang ist **additiv** und blockiert die Pipeline nie.

Nicht Teil dieses Konzepts (bewusst): Änderungen an `ideation_agent.md`,
`browsergame_expert.md` oder `evaluation_agent.md` selbst — die bleiben unverändert.
Umgesetzt wurden: die Agenten-Datei, Einbindung in `gameotron.md`, Einträge in
`AGENTS.md` (Architektur, Pipeline-Order, Datenfluss, Retry-Policy, Gotcha) und das
MCP-Setup (`opencode.jsonc` + Umgebungsvariablen; siehe §9).

---

## 2. Recherche-Ergebnisse (Faktenlage)

### 2.1 Offizieller GitHub MCP Server

Der offizielle Server (`github/github-mcp-server`, remote unter
`https://api.githubcopilot.com/mcp/` oder lokal via Docker/Binary) bietet:

| Tool | Relevanz |
|------|----------|
| `create_repository` (Toolset `repos`) | Repository automatisch anlegen ✅ **im Test verifiziert** |
| `search_repositories` | Repository-Suche → Idempotenz ✅ verifiziert |
| `projects_list` / `projects_write` (Toolset `projects`) | theoretisch vorhanden, aber: **der remote Server unter `api.githubcopilot.com/mcp/` expose das Projects-Toolset NICHT** (im Live-Check: 44 Tools, kein `projects_*`) → Project-Operationen laufen über `gh-projects` |
| `issue_write` (Toolset `issues`) | Echte Repo-Issues anlegen (Fallback, s. Variante B) |

**Kritische Lücke (verifiziert in `pkg/github/projects.go`):**
Der offizielle Server enthält **kein Tool zum Anlegen von Draft Issues**.
`projects_write` kennt die Methoden `add_project_item`, `update_project_item`,
`delete_project_item`, `update_project_items`, `create_project_status_update`,
`create_project_view`, `update_project_view`, `delete_project_view`, `create_project`,
`create_iteration_field` — aber **keine** `addProjectV2DraftIssue`-Entsprechung.
Auch im gesamten Server-Code existiert kein `DraftIssue`-Vorkommen.

### 2.2 GitHub-API dahinter

Die GraphQL-Mutation existiert offiziell und ist dokumentiert:

```graphql
mutation {
  addProjectV2DraftIssue(input: {
    projectId: "PVT_...",
    title: "Konzept 01: ...",
    body: "..."
  }) {
    projectItem { id }
  }
}
```

Quelle: https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects

### 2.3 Zweiter MCP-Server als Draft-Issue-Lösung

Geprüfte MCP-Server:

| Server | Draft Issues? |
|--------|---------------|
| `github/github-mcp-server` (offiziell) | ❌ nein |
| `EMBLEM-NLP/gh-projects-mcp` v1.9.0 | ✅ **ja** — `gh_project_item_create` („Create a draft-issue item directly on a board"), dazu `gh_project_draft_edit`, `gh_project_draft_convert`, `gh_project_item_list` |
| `joaodotwork/plantas-github-projects-mcp` | ❌ nein (nur echte Issues via `create_issue` + `add_issue_to_project`) |
| `aenix-io/aeman` | ❌ nein (eigenes Board-System, kein GitHub-Draft-Issue) |

`gh-projects-mcp` läuft über den lokalen `gh`-CLI-Auth oder einen direkten Token
(`GH_PROJECTS_TOKEN` / `GITHUB_TOKEN`), braucht Node.js 18+ und erfüllt die Anforderung
„alle GitHub-Operationen über MCP" — es ist selbst ein MCP-Server.

> **Früherer Recherche-Hinweis „Issue #8: Draft Issues unsupported"** bezieht sich auf eine
> ältere Version; v1.9.0 (aktueller README-Stand) listet die Draft-Tools explizit auf.

### 2.4 PAT-Scopes

| Scope | Wofür |
|-------|-------|
| `repo` | Repository anlegen/lesen (klassischer PAT) |
| `project` | Project- und Draft-Issue-Mutationen (impliziert Lesezugriff) |
| `read:project` | reine Lesezugriffe (wird vom offiziellen Server als OAuth-Challenge-Scope genannt; bei PAT mit `project` abgedeckt) |

### 2.5 GitHub Free Plan

Laut https://docs.github.com/en/get-started/learning-about-github/githubs-plans enthalten
**GitHub Free (persönlich)** und **GitHub Free (Organisationen)** u. a. unbegrenzte Repositories
und die volle Feature-Menge der jeweiligen Kategorie — **Projects v2 inkl. Draft Issues,
Custom Fields und Views sind keine bezahlten Features** (sie erscheinen in keiner
Paywall-Liste von Team/Enterprise). GraphQL-API-Zugriff auf Projects ist ebenfalls frei.
→ Alle hier vorgeschlagenen Operationen laufen auf Free (Details in Tabelle §7).

---

## 3. Empfohlene Architektur (Variante A — „zwei MCP-Server")

```
ideation_agent ─► browsergame_expert ─► approval ─► evaluation_agent
   │                    │                               │
   │ concepts.txt       │ concepts_with_review.txt      │ selected_concept.txt
   ▼                    ▼                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ projects_agent  (NEU, .opencode/agents/projects_agent.md)          │
│                                                                     │
│  1. github (offizieller MCP)                                        │
│     ├─ search_repositories     → Repo vorhanden?                    │
│     ├─ create_repository      → wenn nicht                         │
│     └─ create_or_update_file  → 3 Input-Dateien als Anhänge │
│  1b. gh-projects                                                  │
│     ├─ gh_project_list         → Project vorhanden?                 │
│     └─ gh_project_create       → wenn nicht                        │
│                                                                     │
│  2. gh-projects (EMBLEM-NLP MCP)                                    │
│     ├─ gh_project_field_list/create → 6 Board-Felder (idempotent) │
│     ├─ gh_project_item_list         → vorhandene Titel lesen        │
│     ├─ gh_project_item_create       → 20× Draft Issue               │
│     ├─ gh_project_item_edit         → 120× Feldwert befüllen        │
│     ├─ gh_project_item_create       → 1× „Ausgewähltes Konzept:"    │
│     ├─ gh_project_item_archive      → 19× Verlierer-Drafts archiv.  │
│     ├─ gh_project_draft_convert     → Gewinner-Draft → echtes Issue │
│     └─ gh_project_item_list         → Verifikation                  │
│                                                                     │
│  OUTPUT: projects_publish_report.txt                                │
└─────────────────────────────────────────────────────────────────────┘
        │
        ▼
GitHub Free Account:  Repo + Projects-Board
  ├─ 20 Draft Issues „Konzept 01 … 20" mit Feldern
  │   HOOK/TOUCH/THEME/NOTES + TOTAL SCORE/RANK
  │   → davon 19 archiviert, Gewinner als ECHTES Issue im Run-Repo
  └─ 1 Draft Issue „Ausgewähltes Konzept:" + 3 Anhänge
     (selected_concept.txt, concepts.txt, concepts_with_review.txt)
```

### Zuordnung Operation → MCP-Tool

| # | Operation | MCP-Server | Tool / Methode |
|---|-----------|-----------|----------------|
| 1 | Repository suchen | `github` | `search_repositories` |
| 2 | Repository anlegen | `github` | `create_repository` (`autoInit: true`, `private: true`) |
| 3 | Project suchen (Idempotenz) | `gh-projects` | `gh_project_list` (`owner`) → Titel abgleichen |
| 4 | Project anlegen | `gh-projects` | `gh_project_create` (`owner`, `title`) |
| 5 | Vorhandene Items lesen (Idempotenz) | `gh-projects` | `gh_project_item_list` (`owner`, `number`) |
| 6 | **Draft Issue anlegen** | `gh-projects` | `gh_project_item_create` (`owner`, `number`, `title`, `body`) |
| 7 | Draft Issue nachträglich korrigieren | `gh-projects` | `gh_project_draft_edit` (`itemId`, `title`, `body`) |
| 8 | Board-Felder auslesen (Idempotenz) | `gh-projects` | `gh_project_field_list` (`owner`, `number`) |
| 9 | Board-Felder anlegen (fehlende) | `gh-projects` | `gh_project_field_create` (`owner`, `number`, `name`, `dataType`) — `HOOK`/`TOUCH-FRIENDLINESS`/`THEME INTEGRATION` = NUMBER, `EXPERT NOTES` = TEXT (Quelle: `concepts_with_review.txt`) sowie `TOTAL SCORE`/`RANK` = NUMBER (Quelle: Scoring-Tabelle in `selected_concept.txt`) |
| 10 | **Feldwert befüllen** (20 × 6 = 120) | `gh-projects` | `gh_project_item_edit` (`projectId`, `itemId`, `fieldId`, `valueType`, `value`) |
| 11 | **Anhänge: 3 Input-Dateien ins Repo** | `github` | `create_or_update_file` (`owner`, `repo`, `path`, `content`, `branch`, `message`) ×3 — `selected_concept.txt`, `concepts.txt`, `concepts_with_review.txt`; idempotent über `get_file_contents` (vorhanden → überspringen bzw. `sha` für Update) |
| 12 | **Selected-Concept-Draft** anlegen | `gh-projects` | `gh_project_item_create` (`owner`, `number`, title `Ausgewähltes Konzept: …`, Body = Dateiinhalt + 3 Anhangslinks) |
| 13 | **Verlierer-Drafts archivieren** (19×) | `gh-projects` | `gh_project_item_archive` (`owner`, `number`, `itemId`) — alle `Konzept NN:` außer dem Gewinner; idempotent über `isArchived`; nie `gh_project_item_delete` |
| 14 | **Gewinner-Draft → echtes Issue** | `gh-projects` | `gh_project_draft_convert` (`itemId`, `repoOwner`, `repo: <REPO_NAME>` = `gameotron-<RUN_ID>-<theme-slug>`) — Item behält seine Projekt-ID, Felder bleiben erhalten; idempotent über `content.__typename` |
| 15 | Verifikation | `gh-projects` | `gh_project_item_list` → 19× `Konzept ` archiviert + Gewinner als `Issue` + 1× `Ausgewähltes Konzept:` als Draft, Felder-Spotcheck am Gewinner |

> **Praxis-Abweichung von der Originalplanung:** Geplant war `projects_list`/`projects_write`
> des offiziellen Servers für Schritte 3–4. Der live verbundene Remote-Server expose das
> Projects-Toolset jedoch nicht — beide Schritte laufen zuverlässig über `gh-projects`
> (im End-to-End-Test verifiziert). Repo-Operationen bleiben beim offiziellen Server.

### Alternative Variante B (nur offizieller MCP, kein zweiter Server)

Wenn ein zweider Server unerwünscht ist: statt Draft Issues **echte Repo-Issues** anlegen
(`issue_write`) und per `projects_write`/`add_project_item` ins Board hängen.
- Vorteil: nur ein MCP-Server, offizieller Support.
- Nachteil: es sind **keine Draft Issues** (verletzt die Kernanforderung), das Repo wird mit
  20 offenen Issues „verschmutzt"; Konzepte wären als `concept`-Label markierbar, aber nicht
  austauschbar wie Drafts.
→ **Nur als Fallback, wenn die Zweitserver-Integration scheitert.**

### Verworfene Variante C (nicht MCP-konform)

`gh api graphql -f query='mutation { addProjectV2DraftIssue(...) }'` als Shell-Fallback.
Verworfen, weil die Anforderung lautet: **alle GitHub-Operationen über MCP**.

---

## 4. Setup (einmalig, Implementierungsschritt)

### 4.1 Umgebungsvariablen (AGENTS.md-konform, nie im Repo)

```powershell
# Windows PowerShell — Quelle: Umgebung/Secret-Store, hartcodiert NIE im Repo
$env:GITHUB_PAT = "<klassischer PAT mit Scope: repo, project>"
```

> Entspricht der AGENTS.md-Regel: Zugangsdaten nur über Umgebungsvariablen
> (`$ITCH_USERNAME` / `$BUTLER_API_KEY`-Prinzip).

### 4.2 MCP-Server registrieren (OpenCode)

```sh
# 1. Offizieller GitHub MCP (remote, PAT als Header)
opencode mcp add github --url https://api.githubcopilot.com/mcp/ `
  --header 'Authorization: Bearer {env:GITHUB_PAT}'

# 2. Draft-Issue-fähiger Projects-MCP (lokal, Node 18+ nötig)
#    (Repo einmalig klonen, z. B. nach einem Tool-Verzeichnis außerhalb des Repos)
opencode mcp add gh-projects `
  --env GH_PROJECTS_TOKEN={env:GITHUB_PAT} `
  -- node <Pfad>/gh-projects-mcp/server.mjs
```

Entsprechende `opencode.jsonc`-Konfiguration:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "github": {
        "type": "remote",
        "url": "https://api.githubcopilot.com/mcp/",
        "oauth": false,
        "headers": { "Authorization": "Bearer {env:GITHUB_PAT}" }
      },
      "gh-projects": {
        "type": "local",
        "command": ["node", "<Pfad>/gh-projects-mcp/server.mjs"],
        "environment": { "GH_PROJECTS_TOKEN": "{env:GITHUB_PAT}" }
      }
    }
  }
}
```

**Hinweis zu AGENTS.md:** Dort steht „No `opencode.json` für Agenten" (Agenten werden manuell
per Name aufgerufen). MCP-Server erfordern aber eine OpenCode-Konfiguration — deshalb existiert
`opencode.jsonc` im Repo-Root **ausschließlich** zur Registrierung der beiden MCP-Server
(Umgesetzt, s. §4.1/§9; enthält nur `{env:…}`-Platzhalter, keine Secrets).

### 4.3 Verifikation nach Setup

```sh
opencode mcp list        # beide Server: "connected"
```

Im späteren Testlauf: erster Tool-Aufruf (`gh_project_list` mit leerem Ergebnis ist OK)
bestätigt Auth + Scopes.

---

## 5. Der neue Agent: Spezifikation & Ablauf

### 5.1 Agenten-Datei (Entwurf, Stil wie bestehende Agent-Files)

Datei: **`.opencode/agents/projects_agent.md`** (vollständige Spezifikation liegt dort;
Kernpunkte):

```markdown
# Projects Agent

## Role
Publish the run's results to a GitHub Projects board AFTER evaluation:
one draft issue per concept, the expert-score fields filled from
concepts_with_review.txt, and a final selected-concept draft with
selected_concept.txt attached. Additive, never aborts the pipeline.

## Position in pipeline
Phase 2, last step — after evaluation_agent
(ideation → browsergame_expert → approval → evaluation → projects_agent)

## Input
- concepts.txt, concepts_with_review.txt, selected_concept.txt
- env: GITHUB_PAT (scopes: repo, project), GITHUB_OWNER

## Board fields (6 total)
- HOOK (NUMBER), TOUCH-FRIENDLINESS (NUMBER), THEME INTEGRATION (NUMBER),
  EXPERT NOTES (TEXT) — Quelle: concepts_with_review.txt
- TOTAL SCORE (NUMBER), RANK (NUMBER) — Quelle: Scoring-Tabelle in selected_concept.txt

## Output
- projects_publish_report.txt

## Failure policy
Additive and never blocking: on MCP/auth failure log a warning, write a
partial report, return normally. Missing input files = fail fast (sequencing
error — evaluation must run first).
```

### 5.2 Pipeline-Position

Neuer **letzter** Schritt in **Phase 2 (Ideation)** des Orchestrators,
**direkt nach `evaluation_agent`**:

```
Phase 2: Ideation
- Use ideation_agent to generate 20 distinct game concepts …      → concepts.txt
- Have browsergame_expert review the concepts …                  → concepts_with_review.txt
- Get user approval …
- Use evaluation_agent to rank concepts …                        → selected_concept.txt
- Use projects_agent to publish drafts, fill expert fields,
  add selected-concept draft                                    → projects_publish_report.txt   (NEU)
```

Begründung: `projects_agent` braucht zwingend `selected_concept.txt`
(Selected-Concept-Draft) und `concepts_with_review.txt` (Feld-Befüllung) — er kann
also erst **nach** Evaluation laufen. Er ersetzt keinen bestehenden Schritt und
fügt keinen Approval-Gate ein — Publish ist rein additiv.

### 5.3 Datenfluss-Eintrag (Ergänzung für AGENTS.md)

| Agent | Produces | Consumes |
|-------|----------|----------|
| `projects_agent` | `projects_publish_report.txt` | `concepts.txt` + `concepts_with_review.txt` + `selected_concept.txt` |

### 5.4 Pseudosequenz (im Agenten)

```
INPUT:  concepts.txt            (20 nummerierte Konzepte)
        concepts_with_review.txt (20 × HOOK/TOUCH/THEME/NOTES im Expert-Format)
        selected_concept.txt     (Gewinner-Konzept)
        → fehlende/leere Datei = FAIL FAST (Evaluation muss vorher laufen)
CONFIG: OWNER          = $env:GITHUB_OWNER (sonst Account aus PAT)
        RUN_ID         = <YYYYMMDD_HHMMSS>            # Ordner/Log-Name des Runs
        THEME_SLUG     = slug(theme.txt)              # "Coin Flip" → "coin-flip" (optional)
        REPO_NAME      = "gameotron-" + RUN_ID + ("-" + THEME_SLUG, falls vorhanden)
        PROJECT_TITLE  = "Gameotron Konzepte " + RUN_ID + (" · " + Theme, falls vorhanden)
        # Eindeutig pro Run → mehrere Läufe am selten Tag kollidieren nie
        # (Legacy-Run 20261204_145026: REPO_NAME="gameotron-concepts",
        #  PROJECT_TITLE="Gameotron Konzepte 2026-12-04" — unverändert)

PHASE 1 — Repository (idempotent)
  r = github.search_repositories(query: REPO_NAME)
  if not found:
      github.create_repository(name: REPO_NAME, autoInit: true,
                               private: true, description: "...")

PHASE 2 — Project (idempotent)
  ps = gh-projects.gh_project_list(owner: OWNER)
  p  = ps.projects.find(t => t.title == PROJECT_TITLE && !t.closed)
  if not p:
      p = gh-projects.gh_project_create(owner: OWNER, title: PROJECT_TITLE)
  projectNumber = p.number

PHASE 3 — Board-Felder anlegen (6, idempotent, namebasiert)
  fields = gh-projects.gh_project_field_list(owner, projectNumber)
  for spec in [HOOK:NUMBER, TOUCH-FRIENDLINESS:NUMBER,
               THEME INTEGRATION:NUMBER, EXPERT NOTES:TEXT,
               TOTAL SCORE:NUMBER, RANK:NUMBER]:
      if spec.name not in fields:            # nie anlegen, was existiert
          gh-projects.gh_project_field_create(owner, projectNumber,
                                              name: spec.name, dataType: spec.type)
  fieldId["HOOK"] etc. frisch aus field_list auflösen   # nie hardcoden

PHASE 4 — 20 Draft Issues (idempotent)
  existing = gh-projects.gh_project_item_list(owner, number: projectNumber)
  for each concept c in 1..20:
      title = "Konzept {NN}: {erste Zeile des Hooks}"
      if title in existing.titles:  reuse item (kein Duplikat)
      else: gh-projects.gh_project_item_create(owner, number, title, body)
      itemId[NN] = item.id

PHASE 5 — Felder befüllen (120 Werte = 20 × 6)
  scores = parse(concepts_with_review.txt)   # CONCEPT #N → (hook, touch, theme, notes)
  table  = parse(selected_concept.txt)       # SCORING-Tabelle → (total, rank) pro #N
  for NN in 1..20:
      gh-projects.gh_project_item_edit(projectId: PVT_…, itemId: itemId[NN],
          fieldId: fieldId["HOOK"], valueType: "number", value: str(scores[NN].hook))
      … analog TOUCH-FRIENDLINESS, THEME INTEGRATION …
      gh-projects.gh_project_item_edit(…, fieldId: fieldId["EXPERT NOTES"],
          valueType: "text", value: scores[NN].notes)
      gh-projects.gh_project_item_edit(…, fieldId: fieldId["TOTAL SCORE"],
          valueType: "number", value: table[NN].total)   # z. B. "4.75"
      gh-projects.gh_project_item_edit(…, fieldId: fieldId["RANK"],
          valueType: "number", value: str(table[NN].rank))

PHASE 6 — Archive input files + Selected Concept (Anhänge + Draft)
  for f in ["selected_concept.txt", "concepts.txt", "concepts_with_review.txt"]:
      if not exists(f on branch main):          # get_file_contents → sonst skip
          github.create_or_update_file(owner, repo: REPO_NAME,
              path: f, content: file_text(f), branch: "main",
              message: "Add <label> (run <RUN_ID>)")
  if not existing title startsWith "Ausgewähltes Konzept:":
      gh-projects.gh_project_item_create(owner, number,
          title: "Ausgewähltes Konzept: <Titel>",
          body: file_text + 3 Anhangslinks(blob-URLs) + Footer "Status: Selected")
  else if body ohne Anhangslinks:
      gh-projects.gh_project_draft_edit(itemId, body: …)   # nachrüsten

PHASE 6b — Board auf den Gewinner verdichten (nach evaluation_agent)
  winner = parse(selected_concept.txt)          # "WINNING CONCEPT: #N" → NN
  for item in gh-projects.gh_project_item_list(owner, number):
      m = title match "Konzept (\d+):"
      if m and int(m[1]) != winner and not item.isArchived:
          gh-projects.gh_project_item_archive(owner, number, itemId: item.id)
      # Gewinner-Draft → echtes Issue im Run-Repo (REPO_NAME aus CONFIG)
      if m and int(m[1]) == winner and content.__typename == "DraftIssue":
          gh-projects.gh_project_draft_convert(itemId: item.id,
              repoOwner: OWNER, repo: REPO_NAME)
  # „Ausgewähltes Konzept:"-Draft bleibt Draft (Report + Anhänge)

PHASE 7 — Verifikation
  final = gh-projects.gh_project_item_list(...)
  count(unarchived items with prefix "Konzept ") == 1 (nur der Gewinner)
  count(archived items with prefix "Konzept ") == 19
  winner content.__typename == "Issue"          # Konvertierung erfolgreich
  count(items with prefix "Ausgewähltes Konzept:") == 1 (Draft)
  Spotcheck: Feldwerte (inkl. TOTAL SCORE/RANK) am Gewinner gegen die Quelldateien
  else: WARN in Log, nicht abbrechen (Partial-Success)

PHASE 8 — Report + Logging (AGENTS.md-Konvention)
  schreibe projects_publish_report.txt:
    repo=<url>  project=<url>  drafts=<n>/20  fields=<n>/120  selected=<url>
    archived=19/19  converted=1/1
  ins Run-Log: "[HHmmss] projects_agent: repo=<…> project=<…> drafts=20/20 fields=120/120 selected=<url> archived=19/19 converted=1/1"
```

**Titel-/Body-Format der Draft Issues:**

```
Titel: Konzept 07: <Hook-Zeile>
Body:
  <voller Konzepttext aus concepts.txt, nummeriert wie erzeugt>
  ---
  Quelle: ideation_agent · Run: YYYYMMDD_HHMMSS · Status: Draft
```

**Selected-Concept-Draft:**

```
Titel: Ausgewähltes Konzept: <Titelzeile aus selected_concept.txt>
Body:
  <voller Inhalt von selected_concept.txt>
  ---
  Anhänge (im Repo gameotron-<RUN_ID>-<theme-slug>, committet von projects_agent):
  - selected_concept.txt  (diese Datei)
    https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/selected_concept.txt
  - concepts.txt (20 Ideation-Konzepte)
    https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/concepts.txt
  - concepts_with_review.txt (Experten-Scores)
    https://github.com/<OWNER>/gameotron-<RUN_ID>-<theme-slug>/blob/main/concepts_with_review.txt
  ---
  Quelle: evaluation_agent · Run: YYYYMMDD_HHMMSS · Status: Selected
```

Idempotenz-Marken: `Konzept NN:`-Präfix (20 Drafts) und `Ausgewähltes Konzept:`-Präfix
(1 Draft); Feldbefüllung ist wertidempotent (gleicher Wert erneut = No-Op);
Repo-Artefakte pfadidempotent (`get_file_contents` vor dem Commit — vorhanden →
überspringen bzw. `sha` für Update).

---

## 6. Idempotenz, Fehlerbehandlung, Retry

| Situation | Verhalten |
|-----------|-----------|
| Repo existiert bereits | `search_repositories`-Treffer → überspringen (kein Fehler) |
| Project existiert bereits | `gh_project_list`-Treffer → wiederverwenden |
| Draft Issue existiert bereits | Titel in `gh_project_item_list` → Item wiederverwenden (kein Duplikat) |
| Expert-Feld existiert bereits | `gh_project_field_list`-Treffer → befüllen statt anlegen |
| Rate limit / 429 | Wartezeit aus Response, max. 3 Versuche (pro Zeile der AGENTS.md-Retry-Policy angelehnt) |
| `gh-projects`-Server nicht erreichbar | Publish abbrechen, die drei Input-Dateien bleiben unangetastet gültig (Publish ist **additiv**, nie blockierend) — Log-Warnung, Pipeline-Run ist trotzdem erfolgreich |
| Teilfehler (z. B. 17/20 geschrieben) | Nächster Lauf füllt die restlichen 3 nach (durch Titel-Deduplizierung automatisch); Felder wertidempotent nachgezogen |
| PAT ohne `project`-Scope | Klare Fehlermeldung „401/403 + Scope-Hinweis" — Anweisung: PAT mit `repo`,`project` neu erzeugen |
| `concepts.txt` / `concepts_with_review.txt` / `selected_concept.txt` fehlt/leer | **FAIL FAST** ohne GitHub-Operationen — Sequencing-Fehler: `evaluation_agent` (bzw. Vorläufer) muss vorher laufen; Retry erst nach Korrektur |

**Vorgeschlagene Zeile für die AGENTS.md-Retry-Policy-Tabelle:**

| Agent | Retries | On exhaustion |
|-------|---------|---------------|
| `projects_agent` | 1 | Proceed with warnings (Publish ist additiv; `concepts.txt` bleibt gültig) |

Wichtig: `projects_agent` liest `concepts.txt` nur — er verändert oder ersetzt den
Ideation-Ergebnis nie. Ein Fehlschlag kostet den Publish, nicht die Pipeline.

---

## 7. Free-Plan-Konformität

| Feature / Operation | Verwendet | Free verfügbar? | Beleg |
|---|---|---|---|
| Private/public Repositories (unbegrenzt) | `create_repository` | ✅ | GitHub-Plan-Doku: „unlimited … repositories" |
| Projects v2 Boards (personal & org) | `gh_project_create` | ✅ | Projects sind in keinem Paid-Only-Feature gelistet |
| Custom Fields (NUMBER/TEXT) auf Projects | `gh_project_field_create` / `gh_project_item_edit` | ✅ | kein Paywall-Hinweis in der Plan-Doku |
| **Draft Issues** | `gh_project_item_create` → `addProjectV2DraftIssue` | ✅ | API-Mutation, kein Plan-Gate |
| Custom Fields / Views (Standard-Status) | mitgeliefert | ✅ | kein Paywall-Hinweis in der Plan-Doku |
| GraphQL-API (Projects) | beide MCP-Server | ✅ | öffentliche API, kein Plan-Gate |
| MCP-Nutzung / PAT | — | ✅ | kein Plan-Feature |
| ❌ **Nicht verwendet:** Team/Enterprise-only Features (z. B. Team-Rollenvorlagen, SAML, Audit-Log, Advanced Security) | — | — | bewusst ausgeschlossen |

**Ergebnis: 100 % Free-konform.**

---

## 8. Risiken & offene Punkte

1. **Zweite MCP-Abhängigkeit:** `gh-projects-mcp` ist Dritt-Software (MIT). Vor Umsetzung
   auf aktuellen Stand prüfen (Version, `gh_project_item_create` vorhanden) — die Recherche
   oben ist der aktuelle README-Stand (v1.9.0).
2. **Node.js-Systemabhängigkeit:** `gh-projects-mcp` braucht Node 18+ (ggf. `gh` CLI).
   Das ist eine *Umgebungs*-Abhängigkeit, kein Repo-Eintrag — kollidiert nicht mit
   „No npm/node/bun" in `.opencode/.gitignore` (das blockiert nur Repo-Dateien).
3. **Kein `opencode.json` im Repo:** MCP-Registrierung erfordert eine OpenCode-Konfiguration;
   muss in Umsetzung ergänzt werden (Global-Config als Alternative, damit das Repo sauber bleibt).
4. **Idempotenz-Marke = Titelpräfix:** Wenn jemand Titel im Board manuell ändert, erkennt der
   Wiederholungslauf das Item nicht und legt ein Duplikat an. Ggf. durch `gh_project_draft_edit`
   oder strengere Markierung (z. B. Run-ID im Body) absichern.
5. **Pipeline-Position des Agenten:** Entschieden und umgesetzt: Phase 2 als **letzter**
   Schritt **nach `evaluation_agent`** — `projects_agent` braucht `selected_concept.txt`
   (Selected-Draft) und `concepts_with_review.txt` (Feld-Befüllung). Die frühere Variante
   (direkt nach `ideation_agent`, ohne Felder) ist obsolet.
6. **Owner-Ermittlung:** `gh_project_create` braucht `owner`. Umgesetzt über die
   Env-Variable `GITHUB_OWNER` (nicht raten).
7. **Kein Issue-Attachment-API:** `selected_concept.txt` wird als Datei im
   Run-Repo `gameotron-<RUN_ID>-<theme-slug>` committet und im Draft-Body verlinkt —
   GitHub bietet keinen Attachment-Upload über die API. Akzeptierter Kompromiss.
8. **Board von heute (ohne Felder):** ~~Board #11 enthält die 20 Drafts des getrimmten
   Testlaufs ohne Expert-Felder und ohne Selected-Draft~~ — **erledigt:** der Live-Pfad
   lief am 2026-12-04 nach (6 Felder × 20 Items = 120 Werte, Selected-Draft mit Anhang),
   Board #11 ist vollständig befüllt.

---

## 9. Umsetzungsstand (Referenz)

| # | Schritt | Status |
|---|---|---|
| 1 | **Agenten-Datei** `.opencode/agents/projects_agent.md` (Spezifikation §5.1) | ✅ umgesetzt |
| 2 | **`gameotron.md`:** Phase 2, `projects_agent` als letzten Schritt nach `evaluation_agent` | ✅ umgesetzt |
| 3 | **`AGENTS.md`:** Architektur-Baum, Pipeline-Order, Datenfluss (`concepts.txt` + `concepts_with_review.txt` + `selected_concept.txt`), Retry-Policy, Gotcha | ✅ umgesetzt |
| 4 | **MCP-Setup:** `opencode.jsonc` mit `github` + `gh-projects`, Env `GITHUB_PAT` / `GITHUB_OWNER` gesetzt, beide Server live verbunden | ✅ umgesetzt |
| 5 | **Grund-Testlauf (getrimmt):** Repo + Board #11 + 20 Draft Issues erzeugt und verifiziert (ohne Felder — der Lauf lief vor dieser Spezifikationsänderung) | ✅ umgesetzt |
| 6 | **Vollständiger Live-Test:** 6 Felder angelegt + 120 Werte befüllt (80 Expert-Scores aus `concepts_with_review.txt` + 40 `TOTAL SCORE`/`RANK` aus `selected_concept.txt`) + Selected-Draft mit Anhang — 2026-12-04 live ausgeführt und verifiziert (Spot-Checks OK) | ✅ umgesetzt |
| 6b | **Artefakte im Repo:** alle drei Input-Dateien (`selected_concept.txt`, `concepts.txt`, `concepts_with_review.txt`) nach `gameotron-concepts` committet (byte-identisch verifiziert) und im Selected-Draft verlinkt | ✅ umgesetzt |
| 6c | **Board verdichten:** 19 Verlierer-Drafts archivieren + Gewinner-Draft per `gh_project_draft_convert` zum Issue konvertieren (Spec + Live) | ✅ umgesetzt |
| 7 | `ideation_agent.md`, `browsergame_expert.md`, `evaluation_agent.md` bleiben **unverändert** (Kreativ-/Review-/Auswahl-Aufgaben vs. Publish-Aufgabe getrennt) | ✅ |
| 8 | **Scope-Erweiterung:** zweiter Publish-Agent `artifacts_agent` (Phasen 3–5, s. §10) | ✅ umgesetzt (Spec) |

**Bereits umgesetzt über dieses Dokument hinaus:** Commit `ce3a1c1`
(Grundvariante) — die in dieser Revision beschriebenen Felder-/Selected-Draft-Ergänzungen
sind in den vier Spezifikationsdateien eingearbeitet; der Live-Nachweis erfolgte am
2026-12-04 (Board #11, inkl. `TOTAL SCORE`/`RANK`).

---

## 10. Erweiterung: `artifacts_agent` (Phasen 3–5)

**Entscheidung:** Statt `projects_agent` weiter auszubauen, gibt es einen **zweiten,
separaten Publish-Agenten** — `.opencode/agents/artifacts_agent.md`. `projects_agent`
beim Ideation-Block (Phase 2), `artifacts_agent` übernimmt alles ab Phase 3.

| Nach | Aktion | Tool(s) |
|------|--------|---------|
| `gdd_agent` | `gdd.md` ins Repo + Draft-Issue `GDD: …` | `create_or_update_file`, `gh_project_item_create` |
| `audio_agent` / `visual_agent` | `audio_direction.txt` / `visual_direction.txt` ins Repo + je ein Draft-Issue (`Audio Direction:` / `Visual Direction:`) | analog |
| `code_agent` / `bugfix_agent` | `index.html` + Review/Test-Dateien (`buglist_*.txt`, `runtime_errors_*.txt`, `test_report_*.txt`) ins Repo — **nur Push, kein Issue** | `create_or_update_file` (mit `sha` für Updates) |
| `review_agent` | **pro Bug ein ECHTES Issue** im Run-Repo (`gameotron-<RUN_ID>-<theme-slug>`), severity-geprefixt `[CRITICAL]`…`[LOW]`, Label via `gh_label_ensure`, aufs Board via `gh_project_item_add` | `gh_issue_create`, `gh_project_item_add` |

Idempotenz: Repo-Pfade pfadbasiert (vorhanden → skip bzw. `sha`-Update =
Versionshistorie), Drafts titelbasiert, Bug-Issues titelbasiert (über
`gh_issue_list state=all`). Die Ausführung erfolgt **beim nächsten vollständigen
Pipeline-Lauf** live — für den aktuellen Run `20261204_145026` existieren noch
keine GDD-/Direction-/Bug-Artefakte (bislang nur die Spec umgesetzt).

Aktualisiert in: `.opencode/agents/artifacts_agent.md` (neu), `gameotron.md`
(Phasen 3/4/5), `AGENTS.md` (Architektur-Baum, Pipeline-Order, Retry-Policy,
Datenfluss, Gotcha).
