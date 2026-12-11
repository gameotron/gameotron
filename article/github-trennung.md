# GitHub aus dem Kontext heraushalten

## Wie eine Agentenpipeline ihre GitHub-Nutzung von „Tool-Debugging im Chat" auf eine deterministische Publication-Plane umstellt

---

## 1. Ausgangslage

Die Gameotron-Pipeline erzeugt in einem Lauf ein komplettes Browserspiel: Theme,
20 Ideen, Bewertung, Game Design Document, Audio-/Visual-Direction, Implementierung,
Review, Bugfixing, Polish und Deployment. GitHub ist dabei kein Nebenschauplatz,
sondern der sichtbare Projektraum: pro Lauf entstehen ein eigenes Repository, ein
Projects-v2-Board, Draft-Issues für Konzepte und Design-Artefakte, echte Issues für
Bugs, Juice-Gaps und Deployment-Aktionen sowie Statusübergänge (`Todo` →
`In Progress` → `Done`).

Bis dahin taten die Agenten das, was Agenten naheliegt: Sie importierten den
gemeinsamen Octokit-Client direkt in ihren Tool-Aufrufen. Jede Operation war ein
eigener Modellschritt, jede ID wurde im Gespräch gehalten, und bei Fehlern wurde
inline debuggt. Das funktioniert — aber es verschmutzt den Kontext und macht den
teuersten Teil des Laufs von Inhalten unabhängig.

Die Token- und Kostenanalyse eines Referenzlaufs (715 Requests, 64,5 Mio. billed
Context, $1,8412 gesamt) zeigte die Schieflage:

| Bereich | Requests | billed Context | Kosten | Anteil |
|---|---:|---:|---:|---:|
| GitHub-attribuiert | 190 | 15,46 Mio. | $0,3889 | 21,1 % |
| davon Publish-/Board-Runs | 113 | — | $0,2031 | — |
| davon Authoring | 89 | — | $0,2117 | — |

Zum Vergleich: 17 rein lokale Artefakt-Writes kosteten 1,81 Mio. Context und
$0,0677. GitHub war damit insgesamt etwa **5,7× teurer** als vergleichbare lokale
Schreibvorgänge, bei Publish-/Board-Runs sogar etwa **3,2×**. Ein großer Teil davon
war kein API-Preis, sondern Kontext: Die GitHub-Tool-Ausgaben im analysierten Lauf
umfassten rund 206.000 Zeichen (≈ 51.000 Tokens), die in allen Folgerequests
mitgeschleppt wurden.

Dazu kamen drei qualitative Probleme:

1. **Statuswahrheit war verhandelbar.** Wenn Agenten IDs und Statuswerte selbst
   auflösen, kann ein Batch versehentlich alle Issues auf `In Progress` setzen,
   bevor die Arbeit beginnt.
2. **Idempotenz war Glückssache.** Ein erneuter Lauf konnte Drafts, Issues oder
   Datei-Commits duplizieren, weil die Prüfung „gibt es das schon?" im Modell
   stattfand statt im Code.
3. **Inhalte flossen durch Argumente.** Große Dateien wie `index.html` mussten
   byte-exakt an Tool-Aufrufe übergeben werden — ein Workaround (lokaler
   Datei-Server, `sha`-Handling), der nur existierte, weil die API im Modell lag.

Die Frage war also nicht „wie rufen wir GitHub schneller auf?", sondern „warum
ruft das Modell GitHub überhaupt auf?".

---

## 2. Hypothese

Wenn GitHub vollständig aus der Content-Plane verschwindet und stattdessen eine
deterministische Publication-Plane mit **einer** Schnittstelle entsteht, dann:

- sieht das Modell nur noch **eine kurze Zusammenfassung** statt aller API-Ausgaben,
- sinken die GitHub-attribuierten Kosten von **$0,389 auf etwa $0,01–0,03 pro Lauf**,
- werden Statusübergänge und Idempotenz **im Code** garantiert statt im Prompt,
- und Content-Agenten bleiben unabhängig von API-Details, IDs und Rate-Limits.

Die Hypothese ist falsifizierbar: Wenn die GitHub-Kosten nicht fallen, obwohl keine
Tool-Ausgaben mehr in den Kontext gelangen, war nicht der Kontext das Problem.
Wenn ein zweiter Lauf Duplikate erzeugt, ist die Queue nicht idempotent. Wenn ein
Agent weiterhin Octokit importiert, ist die Grenze nicht durchgesetzt.

Die gewählte Lösung kombiniert zwei Varianten:

- **V1 — Manifest + deterministischer Publisher:** Jede Phase beschreibt ihre
  GitHub-Arbeit als deklarative Operationsliste; ein Publisher führt sie aus.
- **V3 — ein CLI als einzige Schnittstelle:** `ghx.mjs` ist der einzige erlaubte
  Einstiegspunkt. Kein Agent importiert den Client, kein Agent ruft die API inline.

---

## 3. Umsetzung

### 3.1 Zwei Ebenen statt einer Schleife

```
Content-Plane                          Publication-Plane
─────────────────                      ─────────────────────────────
Agenten schreiben lokale Dateien  ──▶  ghx <command> --run <runDir>
  concepts.txt                           ├─ phase.ts   baut die Queue
  juice_gaps.json                        ├─ publisher.ts führt sie aus
  index.html                             └─ summary + Report
  buglist_*.txt
        │
        └─ keine GitHub-Imports, keine IDs, keine API-Fehler im Kontext
```

Die Content-Plane kennt nur Dateien. Die Publication-Plane kennt nur Operationen.
Dazwischen liegt eine explizite, testbare Grenze.

### 3.2 Der Publisher (`src/publisher.ts`)

Der Publisher führt eine Liste typisierter Operationen aus. Die wichtigsten
Eigenschaften:

- **Idempotenz by design:** Repositories werden über `repo.ensure` erzeugt oder
  wiederverwendet; Dateien werden über Pfad + Inhaltsvergleich committet;
  Issues und Drafts werden über ihren exakten Titel bzw. Titel-Präfix gematcht;
  Felder und Single-Select-Optionen über ihren Namen.
- **ID-Caching pro Prozess:** Projekt-, Feld-, Options- und Item-IDs werden frisch
  aufgelöst und im Prozess zwischengespeichert. Keine ID wird hartcodiert, keine
  ID wandert durch den Prompt.
- **Fehler pro Operation:** Eine fehlgeschlagene Operation bricht die restlichen
  nicht ab. Publishing bleibt additiv und non-blocking. `--strict` dreht das nur
  für Tests und Preflight um.
- **Dateien kommen von der Platte:** `file.commit` liest die Quelle selbst ein.
  `index.html` & Co. passieren weder ein Tool-Argument noch den Kontext.
- **Kompakte Wahrheit:** Jeder Lauf schreibt `publish_summary_<label>.json` mit
  Zählern, Dauer und Fehlern pro Operation sowie einen kurzen menschlichen Report.

Unterstützte Operationen:

| Op | Zweck |
|---|---|
| `repo.ensure` | Repository anlegen/wiederverwenden |
| `file.commit` | Datei aus dem Run-Ordner committen (unverändert = skip) |
| `readme.sync` | Beschreibungsblock zwischen Markern ersetzen |
| `project.ensure` | Projects-v2-Board anlegen/wiederverwenden |
| `project.field.ensure` | Feld inkl. Optionen anlegen/wiederverwenden |
| `issue.ensure` | Issue per exaktem Titel wiederverwenden oder anlegen, optional ans Board |
| `issue.status` | Status per Feld-/Optionsnamen setzen |
| `draft.ensure` | Draft-Issue per Titel/Präfix wiederverwenden oder anlegen |
| `draft.convert` | Draft in ein echtes Issue umwandeln |
| `item.archive` | Nicht benötigte Drafts archivieren (echte Issues bleiben unangetastet) |
| `item.field.set` | Feldwert setzen, Single-Select per Optionsnamen |

### 3.3 Die Queue-Builder (`src/phase.ts`)

`phase.ts` ist bewusst **frei von GitHub-Imports**. Es liest den Run-Ordner,
parst die etablierten Artefaktformate und baut daraus die Operationsliste:

- `deriveRun(runDir)` leitet `RUN_ID`, Theme, Slug, Repo- und Board-Namen aus dem
  Ordnernamen und `theme.txt` ab.
- Parser für Konzepte, Experten-Scores, Ranking-Tabelle, Gewinner, Buglists und
  Juice-Gaps sind reine Funktionen — und damit ohne Credentials testbar.
- `buildConceptsOps`, `buildCheckpointOps(A–E)`, `buildJuicePlanOps`,
  `buildDeployIssueOps`, `buildDeployPushOps`, `buildCommitOps` und
  `buildBoardStatusOps` erzeugen die Queues.

Weil diese Ebene pur ist, funktioniert `--dry-run` ohne `GITHUB_PAT`: Man kann die
komplette Operationsliste inspizieren, bevor irgendetwas die API berührt.

### 3.4 Das CLI (`ghx.mjs`)

`ghx` ist die einzige Schnittstelle. Die wichtigsten Befehle:

```
ghx preflight --run <dir>
ghx publish concepts --run <dir>
ghx publish checkpoint A|B|C|D|E --run <dir>
ghx juice plan --run <dir>
ghx deploy issues --run <dir>
ghx deploy push --run <dir>
ghx commit <file...> --run <dir>
ghx board status --run <dir> --set "<title>=<Status>"
ghx run --queue <queue.json>
```

Globale Flags: `--dry-run` (Queue drucken, keine API), `--strict` (erster Fehler
bricht ab), `--summary <path>`, `--label <name>`.

Exit-Codes sind bewusst grob und pipeline-tauglich:

- `0` — ausgeführt; einzelne Op-Fehler stehen im Summary, Publishing ist additiv.
- `1` — `--strict`-Fehler oder fehlgeschlagener Preflight.
- `2` — Eingabe-/Konfigurationsfehler (fehlender Run-Ordner, kaputtes JSON,
  fehlende Pflichtdatei).

Damit kann der Orchestrator auf `2` mit einem Abbruch der Phase reagieren, ohne
bei einem einzelnen fehlgeschlagenen Board-Add den ganzen Lauf zu verlieren.

### 3.5 Specs statt Inline-API

Alle Agenten-Specs wurden auf die neue Grenze umgestellt:

- `github_setup_agent.md` ruft nur noch `ghx preflight` auf.
- `projects_agent.md` validiert die drei Eingabedateien und ruft
  `ghx publish concepts` auf.
- `artifacts_agent.md` bestimmt nur noch den fälligen Checkpoint und ruft
  `ghx publish checkpoint <X>` auf.
- `juice_agent.md` schreibt `juice_gaps.txt` **und** `juice_gaps.json`; das JSON
  ist die maschinenlesbare Quelle für `ghx juice plan`.
- `deployment_agent.md` nutzt `ghx deploy issues` und `ghx deploy push`; der
  README-Spiegel entsteht über `readme.sync` mit den Markern
  `<!-- GAMEOTRON:DESCRIPTION:START/END -->`.
- `bugfix_agent.md` setzt Status strikt pro Issue über
  `ghx board status --set "<title>=<Status>"`.

Die Orchestrierung (`gameotron.md`) und `AGENTS.md` dokumentieren die Grenze
explizit: **keine `@octokit/*`-Imports, keine Inline-API-Aufrufe.** Der
generische `ghx run --queue <file>`-Pfad bleibt als Escape Hatch für Sonderfälle.

### 3.6 Was tatsächlich ausgeführt wird

Die Queue-Größen des Referenzlaufs zeigen, wie viel Modellarbeit in einen
einzigen Befehl wandert:

| Befehl | Operationen |
|---|---:|
| `publish concepts` | 154 |
| `publish checkpoint C` (Bugs + Testdateien) | 63 |
| `deploy issues` | 9 |
| `publish checkpoint A` | 8 |
| `publish checkpoint E` | 2 |

Vorher wären das potenziell 154 + 63 + 9 + 8 + 2 modellvermittelte Einzelschritte
mit entsprechenden Tool-Ausgaben. Jetzt sind es fünf Befehle und fünf kurze
Summary-Zeilen.

### 3.7 Tests und Guardrails

- Vierzehn `node:test`-Tests decken die reinen Helfer ab: README-Marker-Merge
  (create/append/replace/idempotent), Konzept-Parsing, Score-Parsing,
  Ranking/Gewinner, Buglist-Gruppierung (inkl. Ignorieren von `FIXED BUGS:`),
  Juice-JSON-Formate sowie die Kostenaggregation gegen eine temporäre SQLite-DB.
- `tsc` baut nach `dist/`; `dist/` ist bewusst eingecheckt, damit `ghx` zur
  Laufzeit keinen Build-Schritt braucht.
- Der Publisher archiviert nur Drafts; echte Issues behalten ihre Statuswahrheit.
- Preflight, Publishing und Deployment bleiben getrennt; der Butler-Upload
  benötigt weiterhin eine explizite Nutzerbestätigung.

### 3.8 Kostenanzeige am Laufende

Damit die Hypothese nicht nur einmalig, sondern bei jedem Lauf prüfbar ist,
schreibt `ghx costs --run <runDir>` am Ende automatisch `costs.txt`:

```
ÜBERSICHT
  Requests:              715
  Kontext (Input+Cache): 64.498.260 Tokens
  Geschätzte Kosten:     $1.8412
  GitHub-Anteil:         14,8 % Requests | 17,7 % Kontext | 13,6 % Kosten

TOKENVERBRAUCH
  Input:                 10.354.676
  Output:                294.860
  Cache Read:            54.143.584
  Kosten:                $1.8412
```

Die Daten kommen aus der lokalen OpenCode-Session-DB, nicht aus zusätzlichen
Modellaufrufen. `ghx preflight` legt dafür einmalig `costs_baseline.json` an;
`ghx costs` summiert alle Assistant-Requests der Session-Hierarchie ab diesem
Zeitpunkt. Damit bleibt der Bericht auf den Lauf begrenzt, auch wenn dieselbe
Session mehrere Läufe sieht.

Die GitHub-Attribution ist bewusst eng und reproduzierbar definiert: Ein Request
zählt als GitHub-Arbeit, wenn mindestens ein Tool-Call die API tatsächlich nutzt
(`ghx.mjs`, `github-api`, Octokit, `gh api`, die Legacy-Publish-Skripte) oder die
Session zu einem Publishing-Agenten gehört. Das erklärt auch die Differenz zur
Ausgangsanalyse: Deren 21,1 % umfassten ein breiteres Analysefenster inklusive
Spec-Authoring; der laufbezogene, direkte API-Anteil des Referenzlaufs liegt bei
13,6 % der Kosten und 17,7 % des Kontexts. Beide Zahlen sind gültig — sie
beantworten nur unterschiedliche Fragen, und `costs.txt` macht die engere,
wiederholbare Definition zur Standardmessung.

Ehrliche Einordnung: Validiert sind Build, Unit-Tests, die Dry-Runs der
Queue-Builder und der Kostenbericht gegen den historischen Referenzlauf. Ein
Live-Lauf gegen GitHub mit der neuen Grenze steht noch aus — genau dafür ist der
Messplan unten da.

---

## 4. Nächste Schritte mit Messung

### 4.1 Drei Messläufe, eine Baseline

1. **Baseline:** der bereits analysierte Lauf mit direkter API-Nutzung
   (190 GitHub-Requests, $0,3889, 21,1 % Kostenanteil).
2. **Neu:** derselbe Pipeline-Lauf über `ghx` mit vollständigem Publishing.
3. **A/B-Variante:** derselbe Lauf mit `--no-github` (als nächstes zu
   implementierender Schalter, der alle GitHub-Ops überspringt). Damit lässt sich
   trennen, welcher Anteil der verbleibenden Kosten echte Publishing-Arbeit ist
   und welcher aus dem restlichen Lauf stammt.

### 4.2 Kennzahlen

| Kennzahl | Zielwert |
|---|---|
| GitHub-attribuierte Kosten pro Lauf | **$0,01–0,03** (vorher $0,389) |
| Anteil GitHub am Gesamtkontext | **< 5 %** (vorher 24 %) |
| Modellschritte pro Publish-Phase | **1 Befehl** statt N Tool-Calls |
| Fehlgeschlagene Ops pro Lauf | **< 2**, alle im Summary sichtbar |
| Duplikate bei Wiederholung | **0** Drafts/Issues/Commits |
| Direkte API-Imports in Agenten-Specs | **0** (per Grep-Gate prüfbar) |
| Statuswahrheit | jedes `Done` gehört zu einer abgeschlossenen Arbeit |
| Kostenbericht | `costs.txt` existiert für jeden Lauf, mit Requests, Kontext, Token und GitHub-Anteil |

### 4.3 Konkrete Prüfungen nach dem ersten Live-Lauf

- **Idempotenz:** denselben `publish concepts`-Befehl zweimal ausführen; die
  Zähler müssen beim zweiten Mal `reused`/`unchanged` zeigen, nicht `created`.
- **Statuswahrheit:** Board-Items stichprobenartig gegen die Buglists prüfen —
  kein `Done` ohne Fix, kein `In Progress` für unbegonnene Arbeit.
- **README-Spiegel:** `description.txt` ändern, `ghx deploy push` erneut
  ausführen; der Markerblock muss ersetzt, nicht dupliziert werden.
- **Fehlerpfad:** einen Op absichtlich scheitern lassen (z. B. unbekanntes Feld);
  der Lauf muss mit `failed=1` weiterlaufen und die übrigen Ops ausführen.
- **Kosten:** `costs.txt` des neuen Laufs gegen die Baseline stellen. Wichtig:
  `costs.txt` nutzt die enge, laufbezogene GitHub-Definition; die 21,1 % der
  Ausgangsanalyse stammen aus einem breiteren Fenster. Verglichen werden muss
  deshalb entweder dieselbe Definition oder dieselbe Kennzahl (Kontextanteil).

### 4.4 Offene Risiken

- **Parser-Fragilität:** Buglist- und Score-Formate sind historisch gewachsen.
  Die Parser sind getestet, aber neue Formate brauchen neue Fixtures.
- **Titel-Drift:** Status- und Draft-Matching hängen an exakten Titeln. Wenn ein
  Agent den Titel ändert, findet der Publisher das Item nicht — das ist bewusst
  laut (Fehler im Summary) statt still falsch.
- **GraphQL-Rate-Limits:** Die Queue reduziert Requests, aber ein sehr großer
  Checkpoint C bleibt ein Burst. Bei Bedarf kann der Publisher später gedrosselt
  werden, ohne die Agenten zu ändern.
- **`dist/`-Drift:** Solange `dist/` eingecheckt ist, muss nach Änderungen an
  `src/` gebaut werden. Ein CI-Check (`npm run build && git diff --exit-code`)
  wäre der nächste saubere Schritt.

### 4.5 Ausblick

Die naheliegende Fortsetzung ist der `--no-github`-Modus als echter A/B-Schalter
und eine feinere Aufschlüsselung in `costs.txt` (pro Phase bzw. Agent, plus
automatischer Vergleich mit dem vorherigen Lauf). Damit wird die Hypothese nicht
einmalig, sondern bei jedem Lauf überprüfbar — und die Grenze zwischen Content-
und Publication-Plane bleibt messbar, statt nur dokumentiert.
