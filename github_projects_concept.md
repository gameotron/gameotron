# Konzept: Veröffentlichung der 20 Ideation-Konzepte als Draft Issues in einem GitHub Projects Board

> **Status:** Konzept (nur Dokument, keine Umsetzung)
> **Betrifft:** neuen Agenten `projects_agent` (neue Datei `.opencode/agents/projects_agent.md`,
> Einbindung in Phase 2 des Gameotron-Pipelines)
> **Stand der Recherche:** 2026-12-04

---

## 1. Zielsetzung

Ein **separater, neuer Agent (`projects_agent`)** soll die von `ideation_agent` erzeugte Datei
`concepts.txt` einlesen und die darin aufgelisteten 20 Vorschläge einzeln als **Draft Issues**
in ein **GitHub Projects (v2) Board** schreiben — vollständig über **MCP-Server**, ohne
manuelle Zwischenschritte, ohne Kosten (**GitHub Free Plan**), und **automatisch anlegend**:
weder Repository noch Project müssen vorhanden sein.

Trennung der Verantwortlichkeiten:
- `ideation_agent` bleibt unverändert zuständig für Kreativität (20 Konzepte → `concepts.txt`).
- `projects_agent` ist rein technisch: `concepts.txt` → GitHub Board (Draft Issues) → Report-Datei.
- Der Publish-Vorgang ist **additiv** und blockiert die Pipeline nie.

Nicht Teil dieses Konzepts (bewusst): Änderungen an `ideation_agent.md` selbst. Neu umgesetzt
würden in einem späteren Schritt: die neue Agenten-Datei, Einbindung in `gameotron.md`,
Einträge in `AGENTS.md` (Architektur, Datenfluss, Retry-Policy) und das MCP-Setup.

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
ideation_agent (Phase 2, unverändert)
        │  schreibt
        ▼
   concepts.txt  (20 nummerierte Konzepte)
        │  liest
        ▼
┌───────────────────────────────────────────────────────┐
│ projects_agent  (NEU, .opencode/agents/              │
│                  projects_agent.md)                  │
│                                                       │
│  1. github (offizieller MCP)                          │
│     ├─ search_repositories  → Repo vorhanden?         │
│     └─ create_repository   → wenn nicht              │
│  1b. gh-projects                                     │
│     ├─ gh_project_list       → Project vorhanden?     │
│     └─ gh_project_create     → wenn nicht             │
│                                                       │
│  2. gh-projects (EMBLEM-NLP MCP)                      │
│     ├─ gh_project_item_list   → vorhandene Titel lesen│
│     ├─ gh_project_item_create → 20× Draft Issue       │
│     └─ gh_project_item_list   → Verifikation (Count)  │
│                                                       │
│  OUTPUT: projects_publish_report.txt                  │
└───────────────────────────────────────────────────────┘
        │
        ▼
GitHub Free Account:  Repo (optional) + Projects-Board
                      └─ 20 Draft Issues „Konzept 01 … 20"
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
| 8 | Verifikation | `gh-projects` | `gh_project_item_list` → 20 Treffer mit Präfix |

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

**Hinweis zu AGENTS.md:** Dort steht „No `opencode.json`" (Agenten werden manuell per Name
aufgerufen). MCP-Server erfordern aber eine OpenCode-Konfiguration — die Ergänzung von
`opencode.json(c)` (bzw. Global-Config) ist daher ein Teil des späteren Umsetzungsschritts
und betrifft keine Agenten-`.md`-Dateien.

### 4.3 Verifikation nach Setup

```sh
opencode mcp list        # beide Server: "connected"
```

Im späteren Testlauf: erster Tool-Aufruf (`projects_list` mit leerem Ergebnis ist OK)
bestätigt Auth + Scopes.

---

## 5. Der neue Agent: Spezifikation & Ablauf

### 5.1 Agenten-Datei (Entwurf, Stil wie bestehende Agent-Files)

Neue Datei: **`.opencode/agents/projects_agent.md`** — angelegt im Umsetzungsschritt,
nicht in diesem Konzept-Schritt. Entwurf in Anlehnung an die vorhandene Agentenstruktur:

```markdown
# Projects Agent

## Role
Publish the game concepts from concepts.txt as individual draft issues
in a GitHub Projects board (creating repo/project automatically if missing).

## Input
- concepts file: concepts.txt (20 numbered concepts, produced by ideation_agent)
- env: GITHUB_PAT (scopes: repo, project), GITHUB_OWNER

## Process
1. Read concepts.txt and parse the 20 numbered concepts
2. Ensure repository exists (search → create if missing)
3. Ensure project exists (list_projects → create_project if missing)
4. List existing project items; skip concepts already published (title prefix "Konzept NN:")
5. Create one draft issue per concept (title + full body)
6. Verify: 20 items with prefix present; warn if fewer
7. Write publish report

## Output
- projects_publish_report.txt (repo URL, project URL, created/skipped counts, errors)

## Failure policy
Publishing is additive and never aborts the pipeline: on MCP/auth failure
log a warning, write a partial report, and return normally.
```

### 5.2 Pipeline-Position

Neuer Schritt in **Phase 2 (Ideation)** des Orchestrators, **direkt nach `ideation_agent`**:

```
Phase 2: Ideation
- Use ideation_agent to generate 20 distinct game concepts …   → concepts.txt
- Use projects_agent to publish concepts.txt as draft issues   → projects_publish_report.txt   (NEU)
- Have browsergame_expert review the concepts …
- Get user approval …
- Use evaluation_agent to rank concepts …
```

Begründung: `projects_agent` braucht nur `concepts.txt` (unabhängig von Review/Evaluation),
kann also direkt danach laufen. Er ersetzt keinen bestehenden Schritt und fügt keinen
Approval-Gate ein — Publish ist rein additiv. (Alternative: erst nach Approval-Gate, s. §8/5.)

### 5.3 Datenfluss-Eintrag (Ergänzung für AGENTS.md)

| Agent | Produces | Consumes |
|-------|----------|----------|
| `projects_agent` | `projects_publish_report.txt` | `concepts.txt` |

### 5.4 Pseudosequenz (im Agenten)

```
INPUT:  concepts.txt  (20 nummerierte Konzepte, Titel + Body)
CONFIG: OWNER, REPO_NAME = "gameotron-concepts",
        PROJECT_TITLE   = "Gameotron Konzepte <YYYY-MM-DD>"
        (Owner = $env:GITHUB_OWNER, sonst Account aus PAT)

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

PHASE 3 — 20 Draft Issues (idempotent)
  existing = gh-projects.gh_project_item_list(owner: OWNER, number: projectNumber)
  for each concept c in 1..20:
      title = "Konzept {NN}: {erste Zeile des Hooks}"
      if title in existing.titles:  continue      # Duplikat-Schutz
      gh-projects.gh_project_item_create(
          owner: OWNER, number: projectNumber,
          title, body: full_text(c))              # Body = komplettes Konzept

PHASE 4 — Verifikation
  final = gh-projects.gh_project_item_list(...)
  count(items with prefix "Konzept ") == 20
  else: WARN in Log, nicht abbrechen (Partial-Success)

PHASE 5 — Report + Logging (AGENTS.md-Konvention)
  schreibe projects_publish_report.txt:
    repo=<url>  project=<url>  created=<n>  skipped=<n>  failed=<n>
  ins Run-Log: "[HHmmss] projects_agent: repo=<url> project=<url> drafts=20/20"
```

**Titel-/Body-Format der Draft Issues:**

```
Titel: Konzept 07: <Hook-Zeile>
Body:
  <voller Konzepttext aus concepts.txt, nummeriert wie erzeugt>
  ---
  Quelle: ideation_agent · Run: YYYYMMDD_HHMMSS · Status: Draft
```

Das `Konzept NN:`-Präfix ist die **Idempotenz-Marke**: Wiederholte Läufe erkennen vorhandene
Items über Titelvergleich und legen nur Fehlendes nach.

---

## 6. Idempotenz, Fehlerbehandlung, Retry

| Situation | Verhalten |
|-----------|-----------|
| Repo existiert bereits | `search_repositories`-Treffer → überspringen (kein Fehler) |
| Project existiert bereits | `projects_list`-Treffer → wiederverwenden |
| Draft Issue existiert bereits | Titel in `gh_project_item_list` → überspringen |
| Rate limit / 429 | Wartezeit aus Response, max. 3 Versuche (pro Zeile der AGENTS.md-Retry-Policy angelehnt) |
| `gh-projects`-Server nicht erreichbar | Publish abbrechen, `concepts.txt` bleibt unangetastet gültig (Publish ist **additiv**, nie blockierend) — Log-Warnung, Pipeline läuft weiter zu `browsergame_expert` |
| Teilfehler (z. B. 17/20 geschrieben) | Nächster Lauf füllt die restlichen 3 nach (durch Titel-Deduplizierung automatisch) |
| PAT ohne `project`-Scope | Klare Fehlermeldung „401/403 + Scope-Hinweis" — Anweisung: PAT mit `repo`,`project` neu erzeugen |
| `concepts.txt` fehlt/leer | Agent meldet Fehler und beendet sich ohne GitHub-Operationen (Pipeline-Abbruch erst bei Wiederholung, s. Retry-Policy) |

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
| Projects v2 Boards (personal & org) | `projects_write.create_project` | ✅ | Projects sind in keinem Paid-Only-Feature gelistet |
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
5. **Pipeline-Position des Agenten:** Vorgeschlagen: Phase 2, direkt nach `ideation_agent`
   (alle 20 Konzepte veröffentlichen, unabhängig von Review/Evaluation). Alternative: erst
   nach dem Approval-Gate — dann mit denselben 20 Rohkonzepten, aber verzögert; oder nur die
   ausgewählten Top-Konzepte (widerspricht aber der Anforderung „alle 20 aus concepts.txt").
   Bewusste Entscheidung für den Umsetzungsschritt.
6. **Owner-Ermittlung:** `create_project` braucht `owner` + `owner_type`. Empfehlung:
   explizite Env-Variable `GITHUB_OWNER`, nicht raten.

---

## 9. Umsetzungsumfang späterer Schritt (Referenz)

Wenn dieses Konzept umgesetzt wird, wären das ungefähr:

1. **Neue Agenten-Datei** `.opencode/agents/projects_agent.md` anlegen (Entwurf §5.1)
2. **`gameotron.md`:** Phase 2 um den Aufruf von `projects_agent` ergänzen (§5.2)
3. **`AGENTS.md`:**
   - Architektur-Baum um `projects_agent.md` ergänzen
   - Datenfluss-Tabelle: `projects_agent | projects_publish_report.txt | concepts.txt` (§5.3)
   - Retry-Policy-Tabelle: Zeile für `projects_agent` (§6)
4. **MCP-Setup:** `opencode mcp add` für beide Server (§4.2) + `opencode.jsonc`
   (oder Global-Config), Env-Variablen `GITHUB_PAT` / `GITHUB_OWNER` (§4.1)
5. **Testlauf:** `ideation_agent` → `projects_agent` mit echten 20 Konzepten,
   Verifikation §5.4/Phase 4 + Report-Datei
6. `ideation_agent.md` bleibt **unverändert** (Kreativ-Aufgabe vs. Publish-Aufgabe getrennt)

**In diesem Schritt wurde nichts davon umgesetzt — es existiert ausschließlich dieses Dokument.**
