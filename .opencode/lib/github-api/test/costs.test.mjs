// node --test test/costs.test.mjs
// Pure helpers + an integration test against a temporary SQLite database that
// mirrors the OpenCode schema subset used by src/costs.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  formatPercent,
  parseSince,
  runIdToEpoch,
  writeCostsBaseline,
  writeCostsReport,
} from '../dist/costs.js';

function sqliteAvailable() {
  try {
    execFileSync('sqlite3', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const hasSqlite = sqliteAvailable();

test('runIdToEpoch parses the local run timestamp', () => {
  const epoch = runIdToEpoch('20261209_212135');
  assert.ok(epoch !== null);
  const date = new Date(epoch);
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 9);
  assert.equal(date.getHours(), 21);
  assert.equal(date.getMinutes(), 21);
  assert.equal(date.getSeconds(), 35);
  assert.equal(runIdToEpoch('not-a-run'), null);
});

test('parseSince accepts epoch ms, ISO and rejects garbage', () => {
  assert.equal(parseSince(1700000000000), 1700000000000);
  assert.equal(parseSince('1700000000000'), 1700000000000);
  assert.equal(parseSince('2026-01-01T00:00:00Z'), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(parseSince(undefined), undefined);
  assert.throws(() => parseSince('yesterday'), /invalid --since/);
});

test('formatPercent uses German decimal comma and n/a for a zero base', () => {
  assert.equal(formatPercent(null), 'n/a');
  assert.equal(formatPercent(12.345), '12,3 %');
});

test('writeCostsBaseline writes once and keeps the first start time', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghx-baseline-'));
  const runDir = path.join(tmp, '20260101_000000');
  fs.mkdirSync(runDir, { recursive: true });
  const file = path.join(runDir, 'costs_baseline.json');

  const first = writeCostsBaseline(runDir, 'ses_x');
  assert.equal(first.created, true);
  const firstContent = fs.readFileSync(file, 'utf8');

  const second = writeCostsBaseline(runDir, 'ses_y');
  assert.equal(second.created, false);
  assert.equal(fs.readFileSync(file, 'utf8'), firstContent);
  const parsed = JSON.parse(firstContent);
  assert.equal(parsed.sessionId, 'ses_x');
  assert.ok(Number.isFinite(parsed.since));

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('costs report aggregates requests, tokens, cost and GitHub share', { skip: !hasSqlite }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghx-costs-'));
  const db = path.join(tmp, 'opencode.db');
  const runDir = path.join(tmp, '20260101_000000');
  fs.mkdirSync(runDir, { recursive: true });

  const sql = `
    CREATE TABLE session_v2 (
      id text PRIMARY KEY, parent_id text, directory text, agent text, title text,
      tokens_input integer, tokens_output integer, tokens_reasoning integer,
      tokens_cache_read integer, tokens_cache_write integer, cost real,
      time_created integer, time_updated integer
    );
    CREATE TABLE session_message (
      id text PRIMARY KEY, session_id text, type text, seq integer,
      time_created integer, time_updated integer, data text
    );
    CREATE TABLE session_part (
      message_id text, session_id text, ordinal integer, type text, call_id text,
      time_created integer, time_updated integer, data text,
      PRIMARY KEY (message_id, ordinal)
    );
    INSERT INTO session_v2 (id, parent_id, directory, agent, title, time_created, time_updated)
      VALUES ('ses_root', NULL, '${tmp.replace(/\\/g, '\\\\').replace(/'/g, "''")}', 'plan', 'run', 1, 9);
    INSERT INTO session_v2 (id, parent_id, directory, agent, title, time_created, time_updated)
      VALUES ('ses_pub', 'ses_root', '${tmp.replace(/\\/g, '\\\\').replace(/'/g, "''")}', 'projects_agent', 'publish', 2, 9);
  `;
  execFileSync('sqlite3', [db, sql]);

  const message = (tokens, cost) => JSON.stringify({
    tokens: {
      input: tokens.input,
      output: tokens.output || 0,
      reasoning: tokens.reasoning || 0,
      cache: { read: tokens.cacheRead || 0, write: tokens.cacheWrite || 0 },
    },
    cost,
  });
  const tool = (name, input) => JSON.stringify({
    type: 'tool',
    name,
    state: { status: 'completed', input },
  });

  const rows = [
    ['m1', 'ses_root', 1000, message({ input: 10, output: 5, reasoning: 1, cacheRead: 100, cacheWrite: 2 }, 0.01)],
    ['m2', 'ses_root', 2000, message({ input: 20, output: 10, cacheRead: 200 }, 0.02)],
    ['m3', 'ses_pub', 3000, message({ input: 30, cacheRead: 300 }, 0.03)],
    ['m4', 'ses_root', 500, message({ input: 999, cacheRead: 999 }, 9)],
  ];
  for (const [id, session, time, data] of rows) {
    execFileSync('sqlite3', [
      db,
      `INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data)
       VALUES ('${id}', '${session}', 'assistant', 1, ${time}, ${time}, '${data.replace(/'/g, "''")}');`,
    ]);
  }

  execFileSync('sqlite3', [
    db,
    `INSERT INTO session_part (message_id, session_id, ordinal, type, time_created, time_updated, data)
     VALUES ('m1', 'ses_root', 1, 'tool', 1000, 1000, '${tool('shell', { command: 'node .opencode/lib/github-api/ghx.mjs costs' }).replace(/'/g, "''")}');
     INSERT INTO session_part (message_id, session_id, ordinal, type, time_created, time_updated, data)
     VALUES ('m2', 'ses_root', 1, 'tool', 2000, 2000, '${tool('shell', { command: 'Get-Content index.html' }).replace(/'/g, "''")}');`,
  ]);

  const first = writeCostsReport({
    runDir,
    sessionId: 'ses_root',
    since: 1000,
    dbPath: db,
  });

  assert.equal(first.total.requests, 3);
  assert.equal(first.github.requests, 2);
  assert.equal(first.other.requests, 1);
  assert.equal(first.total.input, 60);
  assert.equal(first.total.cacheRead, 600);
  assert.equal(first.total.context, 660);
  assert.equal(first.total.cost.toFixed(2), '0.06');
  assert.equal(first.github.cost.toFixed(2), '0.04');
  assert.equal(first.shares.requests?.toFixed(1), '66.7');
  assert.equal(first.shares.context?.toFixed(1), '66.7');

  const report = fs.readFileSync(path.join(runDir, 'costs.txt'), 'utf8');
  assert.match(report, /KOSTENBERICHT - Run 20260101_000000/);
  assert.match(report, /GitHub-Anteil:\s+66,7 % Requests/);
  assert.match(report, /GITHUB \(direkte API-Nutzung\)/);

  // Baseline excludes m1 (created before the baseline timestamp).
  fs.writeFileSync(
    path.join(runDir, 'costs_baseline.json'),
    JSON.stringify({ version: 1, sessionId: 'ses_root', since: 1500, createdAt: 'x' }),
    'utf8'
  );
  const second = writeCostsReport({ runDir, dbPath: db });
  assert.equal(second.sinceSource, 'baseline');
  assert.equal(second.total.requests, 2);
  assert.equal(second.github.requests, 1);

  fs.rmSync(tmp, { recursive: true, force: true });
});
