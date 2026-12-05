# Setup-Anleitung: `GITHUB_PAT` und `GITHUB_OWNER`

Schritt-für-Schritt-Anleitung für die beiden Umgebungsvariablen, die der neue
`projects_agent` (und die beiden MCP-Server in `opencode.jsonc`) braucht.
**Dauer: ca. 10 Minuten. Kosten: 0 € (GitHub Free reicht).**

---

## Überblick — wofür die Variablen da sind

| Variable | Inhalt | Wer nutzt sie | Warum |
|---|---|---|---|
| `GITHUB_PAT` | Ein GitHub **Personal Access Token** (klassisch, Scopes `repo` + `project`) | MCP-Server `github` (Header `Authorization: Bearer …`) und MCP-Server `gh-projects` (Env `GH_PROJECTS_TOKEN`) | Anmeldung gegen die GitHub-API: Repository/Project anlegen, Draft Issues schreiben |
| `GITHUB_OWNER` | Dein GitHub-**Benutzername** (Login) | `projects_agent` direkt | Festlegen, wem das Repository und das Project gehören (`gh_project_create` verlangt `owner`, darf nicht geraten werden) |

Grundregel (AGENTS.md): **Variablen nur in der Umgebung setzen, nie ins Repository
schreiben und nie ins Chat pingen.** `opencode.jsonc` enthält deshalb nur
`{env:GITHUB_PAT}`-Platzhalter, kein Token selbst.

---

## Teil A — `GITHUB_OWNER` herausfinden (2 Minuten)

1. Melde dich auf **https://github.com** an.
2. Klicke oben rechts auf deinen Avatar → **Your profile**.
3. Dein Benutzername steht groß unter dem Avatar und in der Adresszeile:

   ```
   https://github.com/<DEIN-BENUTZERNAME>
                              └── das ist GITHUB_OWNER
   ```

   Beispiel: `https://github.com/maxmustermann` → `GITHUB_OWNER = maxmustermann`

4. Merken — das Datum/Groß-Kleinschreibung spielt keine Rolle (GitHub ist
   case-insensitive), aber exakt so wie in der URL eintippen ist am sichersten.

---

## Teil B — `GITHUB_PAT` erstellen (8 Minuten)

Wir brauchen einen **klassischen** Token (fine-grained Tokens unterstützen die
Projects-v2-Mutation `addProjectV2DraftIssue` nicht zuverlässig).

### B1. Zur Token-Seite

1. Melde dich auf **https://github.com** an.
2. Oben rechts auf deinen Avatar klicken → **Settings**.
3. Ganz links in der Navigationsleiste bis unten → **Developer settings**.
4. **Personal access tokens** → **Tokens (classic)**.
5. Button **Generate new token** → **Generate new token (classic)**.

### B2. Token konfigurieren

| Feld | Wert |
|---|---|
| **Note** | z. B. `gameotron-projects-agent` (wiedererkennbar) |
| **Expiration** | empfohlen: **90 days** (länger = größeres Risiko bei Leak; du kannst jederzeit neu erzeugen) |
| **Select scopes** | ☑️ **`repo`** — „Full control of private repositories" (Repository anlegen/lesen) |
| | ☑️ **`project`** — „Full control of projects" (Project + Draft Issues anlegen/ändern) |
| Alles andere | **auslassen** (Least Privilege) |

### B3. Generieren und speichern

1. Ganz unten **Generate token** klicken.
2. **Der Token wird NUR einmal angezeigt** (Seite `ghp_…` bzw. `github_pat_…`).
   Sofort kopieren — danach ist er nicht mehr vollständig sichtbar.
3. Nirgendshin einfügen außer in die Umgebungsvariable unten:
   ❌ nicht ins Chat, ❌ nicht in eine `.md`-Datei, ❌ nicht ins Repo, ❌ nicht in
   eine Shell-Historie, die du teilst.

> **Token verloren oder versehentlich geteilt?** Sofort auf der Token-Seite
> **Regenerate** (alter Token wird ungültig) und die Schritte wiederholen.

---

## Teil C — Variablen dauerhaft setzen (2 Minuten)

Wichtig: Nur `$env:GITHUB_PAT = "…"` in einer offenen PowerShell reicht **nicht** —
der Wert ginge an laufende Programme (inkl. OpenCode) nicht. Speichere sie als
**User-Umgebungsvariable**:

### Variante C1 — PowerShell (schnell)

Neue PowerShell öffnen und ausführen:

```powershell
[Environment]::SetEnvironmentVariable('GITHUB_PAT', '<HIER_TOKEN_EINFUEGEN>', 'User')
[Environment]::SetEnvironmentVariable('GITHUB_OWNER', '<HIER_BENUTZERNAME>', 'User')
```

### Variante C2 — Windows-Dialog

1. `Win + R` → `sysdm.cpl` → **OK**.
2. Tab **Erweitert** → unten **Umgebungsvariablen…**.
3. Im oberen Feld (**Benutzervariablen**) → **Neu…**:
   - Name: `GITHUB_PAT`, Wert: der Token aus B3
   - Name: `GITHUB_OWNER`, Wert: der Login aus Teil A
4. Mit **OK** überall bestätigen.

### C3. In einem **neuen** Terminal prüfen

```powershell
$env:GITHUB_PAT      # muss den Token anzeigen (nur lokal, nicht weitergeben)
$env:GITHUB_OWNER    # muss deinen Login anzeigen
```

Falls leer: Terminal komplett schließen und neu öffnen (alte Sessions erben die
neuen Werte nicht).

---

## Teil D — OpenCode neu starten und verbinden

1. **OpenCode komplett beenden und neu starten** — `{env:GITHUB_PAT}` in
   `opencode.jsonc` wird beim Start des OpenCode-Prozesses aufgelöst; ein laufender
   Prozess bekommt die neu gesetzten Variablen sonst nicht mit.
2. Verbindung prüfen:
   - In OpenCode den Befehl **`/mcps`** aufrufen → beide Server sollten
     **connected** anzeigen:
     - `github` (offizieller GitHub MCP, remote)
     - `gh-projects` (lokal, `C:/Users/<YOU>/.opencode/tools/gh-projects-mcp`)
   - Alternativ testen es wir in der Session: ich rufe `gh_auth_status` und
     `gh_project_list` auf und melde das Ergebnis.
3. Falls `gh-projects` einen Fehler wie `spawnSync gh ENOENT` meldet: Der Server
   arbeitet ohne die GitHub-CLI im API-Modus (über `GH_PROJECTS_TOKEN`) — nur wenn
   er trotz korrekt gesetztem Token auf die CLI besteht, zusätzlich GitHub CLI
   installieren:

   ```powershell
   winget install --id GitHub.cli -e
   # danach Terminal neu öffnen
   ```

---

## Teil E — End-to-End-Verifikation (optional, danach)

Sobald beide Variablen sitzen und OpenCode neu gestartet ist:

1. `projects_agent`-Probeaufruf mit einer kleinen `concepts.txt` (z. B. 2 Konzepte)
   → prüfen, dass Repository `gameotron-<RUN_ID>-<theme-slug>` und Project
   `Gameotron Konzepte <RUN_ID> · <Theme>` automatisch angelegt werden
   (eindeutig pro Run, mehrere Läufe pro Tag möglich; Schema siehe
   `projects_agent.md` bzw. AGENTS.md „Run naming scheme")
2. Im Board unter `https://github.com/<GITHUB_OWNER>?tab=projects` die Draft Issues
   mit Präfix `Konzept NN:` begutachten.
3. Zweiten Lauf starten → **keine** Duplikate (Idempotenz über das Titelpräfix).

---

## Fehlerbehandlung

| Symptom | Ursache | Lösung |
|---|---|---|
| MCP-Server `github` meldet 401 | Token fehlt/abgelaufen/Scope fehlt | Token in B2 mit `repo` + `project` neu erzeugen, C3 + D wiederholen |
| `Resource not accessible by integration` / 403 bei Projects | Scope `project` fehlt am klassischen Token | Token mit `project`-Scope neu erzeugen |
| `gh_project_create` schlägt fehl (owner) | `GITHUB_OWNER` leer/falsch | Teil A + C wiederholen |
| Server in `/mcps` nicht verbunden | OpenCode nicht neu gestartet | D1: OpenCode neu starten |
| `spawnSync gh ENOENT` | GitHub-CLI fehlt (nur wenn CLI-Modus genutzt wird) | D3: `winget install GitHub.cli` |

---

## Sicherheits-Checkliste

- [ ] Token nur in der Umgebungsvariable, **nirgends** im Repository
- [ ] `opencode.jsonc` enthält ausschließlich `{env:GITHUB_PAT}`-Platzhalter
- [ ] Token nicht in Chat/Issue/Ticket eingefügt
- [ ] Ablaufdatum im Blick (empfohlen 90 Tage) → bei Ablauf Schritt B wiederholen
- [ ] Bei Verdacht auf Leak: sofort **Regenerate** auf der Token-Seite
