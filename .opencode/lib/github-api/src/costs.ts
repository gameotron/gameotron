// Run cost report: reads the OpenCode session DB for the current run tree and
// writes a compact `costs.txt` (requests, context, tokens, cost, GitHub share).
//
// Data model (OpenCode DB):
// - session_v2: one row per session (orchestrator + subagents), parent_id links
// - session_message: assistant rows carry tokens + provider cost in `data` JSON
// - session_part: tool calls; the tool name and its input live in `data` JSON
//
// Attribution is deliberately narrow: a request counts as GitHub work when at
// least one of its tool calls actually uses the GitHub API (ghx, Octokit, the
// legacy publish scripts or an MCP GitHub tool) or when it belongs to a
// publishing-agent session. Everything else is "other work".
//
// The report is scoped to the current run:
// - `ghx preflight` writes `costs_baseline.json` (session id + start time)
// - `ghx costs` sums all requests created at/after that baseline
// - without a baseline the run id (YYYYMMDD_HHMMSS) is the fallback start

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export interface TokenTotals {
  requests: number;
  input: number;
  output: number;
  reasoning: number;
  cacheRead: number;
  cacheWrite: number;
  /** Billed context: input + cache read (same metric as the baseline analysis). */
  context: number;
  cost: number;
}

export interface CostShares {
  requests: number | null;
  context: number | null;
  cost: number | null;
}

export interface CostSummary {
  runId: string;
  sessionId: string;
  since: number;
  sinceSource: 'baseline' | 'run-id' | 'override' | 'session-start';
  generatedAt: string;
  dbPath: string;
  file: string;
  total: TokenTotals;
  github: TokenTotals;
  other: TokenTotals;
  shares: CostShares;
}

export interface CostsOptions {
  runDir: string;
  /** Root session id; defaults to OPENCODE_SESSION_ID or the latest root session. */
  sessionId?: string;
  /** Start time (epoch ms or ISO string); overrides the baseline. */
  since?: number | string;
  /** Explicit OpenCode DB path (mainly for tests). */
  dbPath?: string;
}

interface SessionRow {
  id: string;
  agent: string;
  title: string;
}

interface MessageRow {
  id: string;
  sessionId: string;
  input: number;
  output: number;
  reasoning: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
}

interface BaselineFile {
  version: number;
  sessionId: string | null;
  since: number;
  createdAt: string;
}

/** Sessions whose whole work is GitHub publishing. */
const GITHUB_AGENTS = new Set([
  'projects_agent',
  'artifacts_agent',
  'juice_agent',
  'deployment_agent',
  'github_setup_agent',
]);

/**
 * Tool-input markers for direct GitHub API usage. Kept as a list so the SQL
 * and the docs stay in sync.
 */
export const GITHUB_TOOL_MARKERS = [
  'ghx.mjs',
  'github-api',
  'octokit',
  'gh api',
  '_publish_projects',
  '_publish_artifacts',
  '_deploy.mjs',
  '_juice.mjs',
  '_verify_board',
  '_schema.mjs',
  '_pf.mjs',
  '_pf2.mjs',
  '_pf3.mjs',
  '_pf4.mjs',
];

export function emptyTotals(): TokenTotals {
  return {
    requests: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    context: 0,
    cost: 0,
  };
}

export function runIdToEpoch(runId: string): number | null {
  const match = runId.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  return new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  ).getTime();
}

export function parseSince(value: number | string | undefined): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return Number(text);
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) {
    throw new Error(`invalid --since value: ${text} (use epoch ms or an ISO timestamp)`);
  }
  return parsed;
}

function quoteSql(value: string): string {
  return value.replace(/'/g, "''");
}

function resolveDbPath(explicit?: string): string {
  const candidates = [
    explicit,
    process.env.OPENCODE_DB,
    process.env.OPENCODE_DB_PATH,
    path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  try {
    const out = execFileSync('opencode', ['debug', 'paths', 'db'], {
      encoding: 'utf8',
      shell: true,
      timeout: 15000,
    });
    const found = out.trim().split(/\r?\n/).filter(Boolean).pop();
    if (found && fs.existsSync(found.trim())) return found.trim();
  } catch {
    // fall through to the error below
  }

  throw new Error(
    'OpenCode DB not found. Set OPENCODE_DB to your opencode.db path or install the sqlite3 CLI.'
  );
}

function queryJson<T>(dbPath: string, sql: string): T[] {
  let raw = '';
  try {
    raw = execFileSync('sqlite3', ['-json', dbPath, sql], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      timeout: 60000,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `could not query the OpenCode DB (${message}). The report needs the sqlite3 CLI in PATH.`
    );
  }
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  return JSON.parse(text) as T[];
}

function treeCte(rootId: string): string {
  return `WITH RECURSIVE tree(id) AS (
  SELECT id FROM session_v2 WHERE id = '${quoteSql(rootId)}'
  UNION ALL
  SELECT s.id FROM session_v2 s JOIN tree t ON s.parent_id = t.id
)`;
}

function resolveSessionId(dbPath: string, explicit?: string): string {
  const fromEnv = explicit || process.env.OPENCODE_SESSION_ID;
  if (fromEnv) return fromEnv;

  const cwd = process.cwd();
  const normalized = cwd.replace(/\//g, '\\');
  const rows = queryJson<{ id: string }>(
    dbPath,
    `SELECT id FROM session_v2
     WHERE parent_id IS NULL
       AND lower(replace(directory, '/', '\\')) = lower('${quoteSql(normalized)}')
     ORDER BY time_updated DESC LIMIT 1;`
  );
  if (rows.length > 0) return rows[0].id;

  const latest = queryJson<{ id: string }>(
    dbPath,
    `SELECT id FROM session_v2 WHERE parent_id IS NULL ORDER BY time_updated DESC LIMIT 1;`
  );
  if (latest.length > 0) return latest[0].id;

  throw new Error('no OpenCode session found (OPENCODE_SESSION_ID is not set)');
}

function readBaseline(runDir: string): BaselineFile | null {
  const file = path.join(runDir, 'costs_baseline.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as BaselineFile;
  } catch {
    return null;
  }
}

/** Write the run-start baseline once (called by `ghx preflight`). */
export function writeCostsBaseline(
  runDir: string,
  sessionId?: string | null
): { created: boolean; file: string } {
  const file = path.join(runDir, 'costs_baseline.json');
  if (fs.existsSync(file)) return { created: false, file };

  fs.mkdirSync(runDir, { recursive: true });
  const baseline: BaselineFile = {
    version: 1,
    sessionId: sessionId || null,
    since: Date.now(),
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(file, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  return { created: true, file };
}

function detectGithubMessages(
  dbPath: string,
  rootId: string,
  since: number
): Set<string> {
  const markerClauses = GITHUB_TOOL_MARKERS.flatMap((marker) => {
    const escaped = quoteSql(marker.toLowerCase());
    return [
      `lower(COALESCE(json_extract(p.data, '$.state.input.command'), '')) LIKE '%${escaped}%'`,
      `lower(COALESCE(json_extract(p.data, '$.state.input.code'), '')) LIKE '%${escaped}%'`,
    ];
  }).join('\n      OR ');

  const rows = queryJson<{ id: string }>(
    dbPath,
    `${treeCte(rootId)}
SELECT DISTINCT p.message_id AS id
FROM session_part p
JOIN session_message m ON m.id = p.message_id
WHERE p.type = 'tool'
  AND m.type = 'assistant'
  AND m.session_id IN (SELECT id FROM tree)
  AND m.time_created >= ${Math.floor(since)}
  AND (
    lower(COALESCE(json_extract(p.data, '$.name'), '')) LIKE '%github%'
    OR lower(COALESCE(json_extract(p.data, '$.name'), '')) LIKE '%gh-projects%'
    OR lower(COALESCE(json_extract(p.data, '$.name'), '')) LIKE 'gh_%'
    OR (
      lower(COALESCE(json_extract(p.data, '$.name'), '')) IN ('shell', 'execute', 'bash')
      AND (
      ${markerClauses}
      )
    )
  );`
  );
  return new Set(rows.map((row) => row.id));
}

function aggregateMessages(
  messages: MessageRow[],
  sessions: Map<string, SessionRow>,
  githubIds: Set<string>
): { total: TokenTotals; github: TokenTotals; other: TokenTotals } {
  const total = emptyTotals();
  const github = emptyTotals();
  const other = emptyTotals();

  for (const message of messages) {
    const bucket =
      githubIds.has(message.id) ||
      GITHUB_AGENTS.has(sessions.get(message.sessionId)?.agent || '')
        ? github
        : other;

    for (const target of [total, bucket]) {
      target.requests += 1;
      target.input += message.input;
      target.output += message.output;
      target.reasoning += message.reasoning;
      target.cacheRead += message.cacheRead;
      target.cacheWrite += message.cacheWrite;
      target.cost += message.cost;
    }
  }

  for (const target of [total, github, other]) {
    target.context = target.input + target.cacheRead;
  }

  return { total, github, other };
}

function share(part: number, whole: number): number | null {
  if (!whole) return null;
  return (100 * part) / whole;
}

function formatInt(value: number): string {
  return new Intl.NumberFormat('de-DE').format(Math.round(value));
}

function formatUsd(value: number): string {
  return `$${value.toFixed(4)}`;
}

export function formatPercent(value: number | null): string {
  if (value === null) return 'n/a';
  return `${value.toFixed(1).replace('.', ',')} %`;
}

export function renderCostsReport(summary: CostSummary): string {
  const sinceDate = new Date(summary.since);
  const lines = [
    `KOSTENBERICHT - Run ${summary.runId}`,
    `Erstellt:        ${new Date(summary.generatedAt).toLocaleString('de-DE')}`,
    `Session:         ${summary.sessionId}`,
    `Messbeginn:      ${sinceDate.toLocaleString('de-DE')} (${summary.sinceSource})`,
    `Datenquelle:     OpenCode-DB`,
    '',
    'ÜBERSICHT',
    `  Requests:              ${formatInt(summary.total.requests)}`,
    `  Kontext (Input+Cache): ${formatInt(summary.total.context)} Tokens`,
    `  Geschätzte Kosten:     ${formatUsd(summary.total.cost)}`,
    `  GitHub-Anteil:         ${formatPercent(summary.shares.requests)} Requests | ` +
      `${formatPercent(summary.shares.context)} Kontext | ${formatPercent(summary.shares.cost)} Kosten`,
    '',
    'TOKENVERBRAUCH',
    `  Input:                 ${formatInt(summary.total.input)}`,
    `  Output:                ${formatInt(summary.total.output)}`,
    `  Reasoning:             ${formatInt(summary.total.reasoning)}`,
    `  Cache Read:            ${formatInt(summary.total.cacheRead)}`,
    `  Cache Write:           ${formatInt(summary.total.cacheWrite)}`,
    `  Kosten:                ${formatUsd(summary.total.cost)}`,
    '',
    'GITHUB (direkte API-Nutzung)',
    `  Requests:              ${formatInt(summary.github.requests)}`,
    `  Kontext:               ${formatInt(summary.github.context)}`,
    `  Kosten:                ${formatUsd(summary.github.cost)}`,
    '',
    'ÜBRIGE ARBEIT',
    `  Requests:              ${formatInt(summary.other.requests)}`,
    `  Kontext:               ${formatInt(summary.other.context)}`,
    `  Kosten:                ${formatUsd(summary.other.cost)}`,
    '',
    'Hinweis: Kontext = Input + Cache-Read. Kosten sind die vom Provider',
    'gemeldeten Werte aus der OpenCode-Session-DB. Als GitHub zählen Requests',
    'mit mindestens einem GitHub-API-Tool-Call (ghx, Octokit, Legacy-Publish-',
    'Skripte, MCP-GitHub) sowie Sessions der Publishing-Agenten.',
    '',
  ];
  return lines.join('\n');
}

export function formatCostsLine(summary: CostSummary): string {
  return (
    `[ghx] Kosten · Run ${summary.runId} · ${formatInt(summary.total.requests)} Requests · ` +
    `Kontext ${formatInt(summary.total.context)} · ${formatUsd(summary.total.cost)}`
  );
}

export function formatGithubShareLine(summary: CostSummary): string {
  return (
    `[ghx] GitHub-Anteil: ${formatPercent(summary.shares.requests)} Requests · ` +
    `${formatPercent(summary.shares.context)} Kontext · ${formatPercent(summary.shares.cost)} Kosten`
  );
}

/**
 * Build and write `<runDir>/costs.txt`. Never throws for an empty run: an
 * empty report with zero values is still written.
 */
export function writeCostsReport(options: CostsOptions): CostSummary {
  const runDir = path.resolve(options.runDir);
  const runId = path.basename(runDir);
  if (!/^\d{8}_\d{6}$/.test(runId)) {
    throw new Error(`run folder must end with YYYYMMDD_HHMMSS: ${runDir}`);
  }

  const dbPath = resolveDbPath(options.dbPath);
  const baseline = readBaseline(runDir);

  const sessionId = resolveSessionId(
    dbPath,
    options.sessionId || baseline?.sessionId || undefined
  );

  let since: number;
  let sinceSource: CostSummary['sinceSource'];
  const override = parseSince(options.since);
  if (override !== undefined) {
    since = override;
    sinceSource = 'override';
  } else if (baseline && Number.isFinite(baseline.since)) {
    since = baseline.since;
    sinceSource = 'baseline';
  } else {
    const fromRunId = runIdToEpoch(runId);
    if (fromRunId !== null) {
      since = Math.max(0, fromRunId - 60_000);
      sinceSource = 'run-id';
    } else {
      since = 0;
      sinceSource = 'session-start';
    }
  }

  const sessions = new Map<string, SessionRow>();
  const sessionRows = queryJson<SessionRow>(
    dbPath,
    `${treeCte(sessionId)}
SELECT id, COALESCE(agent, '') AS agent, COALESCE(title, '') AS title
FROM session_v2 WHERE id IN (SELECT id FROM tree);`
  );
  for (const row of sessionRows) sessions.set(row.id, row);

  const messages = queryJson<MessageRow>(
    dbPath,
    `${treeCte(sessionId)}
SELECT m.id AS id,
  m.session_id AS sessionId,
  COALESCE(json_extract(m.data, '$.tokens.input'), 0) AS input,
  COALESCE(json_extract(m.data, '$.tokens.output'), 0) AS output,
  COALESCE(json_extract(m.data, '$.tokens.reasoning'), 0) AS reasoning,
  COALESCE(json_extract(m.data, '$.tokens.cache.read'), 0) AS cacheRead,
  COALESCE(json_extract(m.data, '$.tokens.cache.write'), 0) AS cacheWrite,
  COALESCE(json_extract(m.data, '$.cost'), 0) AS cost
FROM session_message m
WHERE m.type = 'assistant'
  AND m.session_id IN (SELECT id FROM tree)
  AND m.time_created >= ${Math.floor(since)};`
  ).map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    input: Number(row.input) || 0,
    output: Number(row.output) || 0,
    reasoning: Number(row.reasoning) || 0,
    cacheRead: Number(row.cacheRead) || 0,
    cacheWrite: Number(row.cacheWrite) || 0,
    cost: Number(row.cost) || 0,
  }));

  const githubIds = detectGithubMessages(dbPath, sessionId, since);
  const { total, github, other } = aggregateMessages(messages, sessions, githubIds);

  const summary: CostSummary = {
    runId,
    sessionId,
    since,
    sinceSource,
    generatedAt: new Date().toISOString(),
    dbPath,
    file: path.join(runDir, 'costs.txt'),
    total,
    github,
    other,
    shares: {
      requests: share(github.requests, total.requests),
      context: share(github.context, total.context),
      cost: share(github.cost, total.cost),
    },
  };

  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(summary.file, renderCostsReport(summary), 'utf8');
  return summary;
}
