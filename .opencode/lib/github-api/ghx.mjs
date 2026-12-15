#!/usr/bin/env node
// ghx — the single GitHub interface for Gameotron agents.
//
// Agents call this CLI instead of importing the Octokit client. Every command
// builds a deterministic queue, optionally prints it (--dry-run), executes it
// and writes a compact JSON summary. File contents never transit the model
// context: commits read the files straight from the run folder.
//
// Usage:
//   node .opencode/lib/github-api/ghx.mjs preflight --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs publish concepts --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs publish checkpoint A --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs juice plan --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs deploy issues --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs deploy push --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs commit <file...> --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs board status --run <runDir> --set "<title>=<Status>"
//   node .opencode/lib/github-api/ghx.mjs board begin --run <runDir> --title "<exact issue title>"
//   node .opencode/lib/github-api/ghx.mjs board finish --run <runDir> --title "<exact issue title>"
//   node .opencode/lib/github-api/ghx.mjs tests issues --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs tests failures --run <runDir>
//   node .opencode/lib/github-api/ghx.mjs tests status --run <runDir> --id <n|review:id> --status "<Status>"
//   node .opencode/lib/github-api/ghx.mjs tests status --run <runDir> --set "<id>=<Status>" [--set ...]
//   node .opencode/lib/github-api/ghx.mjs tests status --run <runDir> --all --status "<Status>"
//   node .opencode/lib/github-api/ghx.mjs run --queue <queue.json>
//   node .opencode/lib/github-api/ghx.mjs costs --run <runDir>
//
// Global flags: --dry-run  --strict  --summary <path>  --label <name>
// costs flags:  --session <id>  --since <epoch-ms|ISO>  --db <opencode.db>
//
// Local mode guard: when the run folder contains `mode.txt` with `local`
// (written by the local orchestrator `gameotron`), every GitHub-touching
// command exits 0 with a "local mode — skipped" line and makes NO API call.
// Only the offline helpers `tests failures` and `costs` keep running.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');

function fail(message, code = 2) {
  console.error(`[ghx] ERROR: ${message}`);
  process.exit(code);
}

function loadPhase() {
  return import(pathToFileURL(path.join(distDir, 'phase.js')).href);
}

async function loadPublisher() {
  if (!fs.existsSync(path.join(distDir, 'publisher.js'))) {
    fail('dist/publisher.js is missing — run: npm run build (in .opencode/lib/github-api)');
  }
  return import(pathToFileURL(path.join(distDir, 'publisher.js')).href);
}

function parseArgs(argv) {
  const positional = [];
  const flags = { sets: [], files: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--strict') flags.strict = true;
    else if (arg === '--run') flags.run = argv[++i];
    else if (arg === '--summary') flags.summary = argv[++i];
    else if (arg === '--label') flags.label = argv[++i];
    else if (arg === '--queue') flags.queue = argv[++i];
    else if (arg === '--set') flags.sets.push(argv[++i]);
    else if (arg === '--title') flags.title = argv[++i];
    else if (arg === '--body') flags.body = argv[++i];
    else if (arg === '--id') flags.id = argv[++i];
    else if (arg === '--status') flags.status = argv[++i];
    else if (arg === '--all') flags.all = true;
    else if (arg === '--message') flags.message = argv[++i];
    else if (arg === '--action') flags.action = argv[++i];
    else if (arg === '--state') flags.state = argv[++i];
    else if (arg === '--session') flags.session = argv[++i];
    else if (arg === '--since') flags.since = argv[++i];
    else if (arg === '--db') flags.db = argv[++i];
    else if (arg.startsWith('--')) fail(`unknown flag: ${arg}`);
    else positional.push(arg);
  }
  return { positional, flags };
}

function requireRun(flags) {
  if (!flags.run) fail('missing --run <gameotron_output/YYYYMMDD_HHMMSS>');
  const runDir = path.resolve(flags.run);
  if (!fs.existsSync(runDir)) fail(`run folder not found: ${runDir}`);
  return runDir;
}

function isLocalMode(runDir) {
  try {
    return fs.readFileSync(path.join(runDir, 'mode.txt'), 'utf8').trim().toLowerCase() === 'local';
  } catch {
    return false;
  }
}

function skipLocal(label) {
  console.log(`[ghx] ${label}: local mode — skipped (no GitHub call)`);
  return 0;
}

function summaryPath(runDir, label, flags) {
  if (flags.summary) return path.resolve(flags.summary);
  const safe = label.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
  return path.join(runDir, `publish_summary_${safe}.json`);
}

function printSummary(summary, summaryFile) {
  console.log(
    `[ghx] ${summary.label} · run ${summary.runId || '?'} · ` +
      `ops ${summary.ops.total} ok=${summary.ops.ok} failed=${summary.ops.failed} · ` +
      `${summary.durationMs} ms`
  );
  console.log(`[ghx] summary: ${summaryFile}`);
  for (const error of summary.errors.slice(0, 5)) {
    console.log(`[ghx] FAILED [${error.index}] ${error.label}: ${error.message}`);
  }
  if (summary.errors.length > 5) {
    console.log(`[ghx] ... ${summary.errors.length - 5} more failures in the summary file`);
  }
}

async function execute({ label, runDir, ops, flags, reportTitle, reportFile, repo, project, runId }) {
  const phase = await loadPhase();
  const publisher = await loadPublisher();

  if (flags.dryRun) {
    console.log(
      JSON.stringify(
        {
          command: label,
          runId,
          repo,
          project,
          ops: ops.length,
          queue: ops,
        },
        null,
        2
      )
    );
    return 0;
  }

  const summary = await publisher.runOps(ops, {
    baseDir: runDir,
    label,
    runId,
    repo,
    project,
    strict: Boolean(flags.strict),
    dryRun: false,
  });

  const outFile = summaryPath(runDir, label, flags);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(summary, null, 2), 'utf8');

  if (reportFile && reportTitle) {
    const ctx = phase.deriveRun(runDir);
    fs.writeFileSync(
      path.join(runDir, reportFile),
      phase.renderReport(reportTitle, ctx, summary),
      'utf8'
    );
    console.log(`[ghx] report: ${path.join(runDir, reportFile)}`);
  }

  printSummary(summary, outFile);
  return summary.ops.failed > 0 && flags.strict ? 1 : 0;
}

async function commandPreflight(runDir, flags) {
  if (isLocalMode(runDir)) return skipLocal('preflight');
  const phase = await loadPhase();
  const ctx = phase.deriveRun(runDir);
  if (flags.dryRun) {
    console.log(`[ghx] preflight would check GITHUB_PAT, GITHUB_OWNER, REST + GraphQL reachability, node, sqlite3 for run ${ctx.runId}`);
    return 0;
  }

  // Cost baseline: written once, before the first probe. `ghx costs` later
  // reports the run delta instead of the whole session history.
  const costs = await import(pathToFileURL(path.join(distDir, 'costs.js')).href);
  const baseline = costs.writeCostsBaseline(
    runDir,
    process.env.OPENCODE_SESSION_ID || null
  );
  if (baseline.created) console.log(`[ghx] cost baseline: ${baseline.file}`);

  const { verifyPreflight } = await import(pathToFileURL(path.join(distDir, 'auth.js')).href);
  const result = await verifyPreflight();

  const toolsOk = result.tools.node.found && result.tools.sqlite3.found;
  const passed =
    result.pat.present &&
    result.owner.present &&
    toolsOk &&
    result.github.reachable &&
    result.projects.reachable &&
    result.projects.projectScope;

  const nodeLine = result.tools.node.found
    ? `node ${result.tools.node.version || ''} (ok)`
    : `MISSING: ${result.tools.node.error}`;
  const sqlite3Line = result.tools.sqlite3.found
    ? `sqlite3 ${result.tools.sqlite3.version || ''} (ok)`
    : `MISSING: ${result.tools.sqlite3.error} (costs.txt will not be generated)`;

  const lines = [
    `GITHUB SETUP CHECK — Run: ${ctx.runId}`,
    `- GITHUB_PAT:     ${result.pat.present ? `set (len ${result.pat.length})` : 'MISSING'}`,
    `- GITHUB_OWNER:   ${result.owner.present ? `set (${result.owner.value})` : 'MISSING'}`,
    `- node:           ${nodeLine}`,
    `- sqlite3:        ${sqlite3Line}`,
    `- GitHub REST:    ${result.github.reachable ? `reachable (login=${result.github.login})` : `NOT REACHABLE: ${result.github.error}`}`,
    `- GitHub GraphQL: ${result.projects.reachable ? `reachable (account=${result.projects.account}, project scope ${result.projects.projectScope ? 'ok' : 'MISSING'})` : `NOT REACHABLE: ${result.projects.error}`}`,
    `- consistency:    ${
      result.consistency.match
        ? 'getAuthenticated().login == GITHUB_OWNER'
        : `MISMATCH (${result.consistency.warning || 'owner differs'})`
    }`,
    `RESULT: ${passed ? 'PASS — pipeline may continue' : 'FAIL — pipeline stopped (fix the items above and restart the run)'}`,
    '',
  ];
  fs.writeFileSync(path.join(runDir, 'github_setup_report.txt'), lines.join('\n'), 'utf8');
  console.log(lines.join('\n'));
  return passed ? 0 : 1;
}

function parseSet(value) {
  const at = value.indexOf('=');
  if (at === -1) fail(`--set expects "<title>=<Status>", got: ${value}`);
  return { title: value.slice(0, at).trim(), status: value.slice(at + 1).trim() };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const command = positional[0];
  const sub = positional[1];
  const phase = await loadPhase();

  if (!command || command === 'help' || command === '--help') {
    console.log('ghx commands: preflight | publish concepts | publish checkpoint <A-E> | juice plan | deploy issues | deploy push | commit <file...> [--message "..."] | board status | board begin | board finish | tests issues | tests failures | tests status | costs | run --queue <file>');
    return 0;
  }

  if (command === 'preflight') {
    return commandPreflight(requireRun(flags), flags);
  }

  if (command === 'costs') {
    const runDir = requireRun(flags);
    const costs = await import(pathToFileURL(path.join(distDir, 'costs.js')).href);
    const summary = costs.writeCostsReport({
      runDir,
      sessionId: flags.session,
      since: flags.since,
      dbPath: flags.db,
    });
    console.log(costs.formatCostsLine(summary));
    console.log(costs.formatGithubShareLine(summary));
    console.log(`[ghx] geschrieben: ${summary.file}`);
    return 0;
  }

  if (command === 'run') {
    if (!flags.queue) fail('missing --queue <file>');
    const queueFile = path.resolve(flags.queue);
    if (!fs.existsSync(queueFile)) fail(`queue not found: ${queueFile}`);
    const raw = JSON.parse(fs.readFileSync(queueFile, 'utf8').replace(/^\uFEFF/, ''));
    const ops = Array.isArray(raw) ? raw : raw.ops;
    if (!Array.isArray(ops)) fail('queue must be an array or { "ops": [...] }');
    const baseDir = path.dirname(queueFile);
    if (isLocalMode(baseDir)) return skipLocal('run');
    const label = flags.label || path.basename(queueFile, '.json');
    const publisher = await loadPublisher();
    if (flags.dryRun) {
      console.log(JSON.stringify({ command: 'run', ops: ops.length, queue: ops }, null, 2));
      return 0;
    }
    const summary = await publisher.runOps(ops, {
      baseDir,
      label,
      strict: Boolean(flags.strict),
    });
    const outFile = summaryPath(baseDir, label, flags);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(summary, null, 2), 'utf8');
    printSummary(summary, outFile);
    return summary.ops.failed > 0 && flags.strict ? 1 : 0;
  }

  const runDir = requireRun(flags);
  const offline = command === 'tests' && sub === 'failures';
  const githubCommand = ['preflight', 'run', 'publish', 'juice', 'deploy', 'commit', 'board', 'tests'].includes(command);
  if (githubCommand && !offline && isLocalMode(runDir)) {
    return skipLocal([command, sub].filter((part) => part && !part.startsWith('-')).join(' '));
  }
  const ctx = phase.deriveRun(runDir);

  if (command === 'publish' && sub === 'concepts') {
    const ops = phase.buildConceptsOps(runDir);
    return execute({
      label: 'concepts',
      runDir,
      ops,
      flags,
      reportTitle: 'PROJECTS PUBLISH REPORT',
      reportFile: 'projects_publish_report.txt',
      repo: ctx.repo,
      project: ctx.board,
      runId: ctx.runId,
    });
  }

  if (command === 'publish' && sub === 'checkpoint') {
    const checkpoint = (positional[2] || '').toUpperCase();
    if (!['A', 'B', 'C', 'D', 'E'].includes(checkpoint)) {
      fail('publish checkpoint needs A, B, C, D or E');
    }
    const ops = phase.buildCheckpointOps(runDir, checkpoint);
    if (checkpoint === 'C') {
      const report = phase.testFailuresReport(runDir);
      if (!flags.dryRun) {
        fs.writeFileSync(
          path.join(runDir, 'test_failures.json'),
          JSON.stringify(report, null, 2),
          'utf8'
        );
      }
      console.log(
        `[ghx] checkpoint C: ${report.failures.length} failed testcase(s)` +
          (report.failures.length > 0 ? ` in ${report.report}` : '')
      );
    }
    if (ops.length === 0) {
      console.log(`[ghx] checkpoint ${checkpoint}: no files to publish (nothing to do)`);
      return 0;
    }
    return execute({
      label: `checkpoint-${checkpoint}`,
      runDir,
      ops,
      flags,
      reportTitle: `ARTIFACTS PUBLISH REPORT (checkpoint ${checkpoint})`,
      reportFile: 'artifacts_publish_report.txt',
      repo: ctx.repo,
      project: ctx.board,
      runId: ctx.runId,
    });
  }

  if (command === 'juice' && sub === 'plan') {
    const ops = phase.buildJuicePlanOps(runDir);
    return execute({
      label: 'juice-plan',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'deploy' && sub === 'issues') {
    const ops = phase.buildDeployIssueOps(runDir);
    return execute({
      label: 'deploy-issues',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'deploy' && sub === 'push') {
    const ops = phase.buildDeployPushOps(runDir);
    return execute({
      label: 'deploy-push',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'commit') {
    const files = positional.slice(1);
    if (files.length === 0) fail('commit needs at least one file path (relative to the run folder)');
    const ops = phase.buildCommitOps(runDir, files, flags.message);
    return execute({
      label: 'commit',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'board' && sub === 'status') {
    const updates = flags.sets.map(parseSet);
    if (flags.title && flags.status) {
      updates.push({ title: flags.title, status: flags.status });
    }
    if (updates.length === 0) fail('board status needs --set "<title>=<Status>"');
    const ops = phase.buildBoardStatusOps(runDir, updates);
    return execute({
      label: 'board-status',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'board' && (sub === 'begin' || sub === 'finish')) {
    const title = flags.title;
    if (!title) fail(`board ${sub} needs --title "<exact issue title>"`);
    const ops =
      sub === 'begin'
        ? phase.buildBoardBeginOps(runDir, title, flags.body)
        : phase.buildBoardStatusOps(runDir, [{ title, status: 'Done' }]);
    return execute({
      label: sub === 'begin' ? 'board-begin' : 'board-done',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  if (command === 'tests' && sub === 'issues') {
    const ops = phase.buildTestIssueOps(runDir);
    if (ops.length === 0) {
      console.log('[ghx] tests issues: no testcases.txt / review_cases.txt entries found');
      return 0;
    }
    return execute({
      label: 'test-issues',
      runDir,
      ops,
      flags,
      reportTitle: 'TEST ISSUES REPORT',
      reportFile: 'test_issues_report.txt',
      repo: ctx.repo,
      project: ctx.board,
      runId: ctx.runId,
    });
  }

  if (command === 'tests' && sub === 'failures') {
    const report = phase.testFailuresReport(runDir);
    const file = path.join(runDir, 'test_failures.json');
    const wrote = !flags.dryRun;
    if (wrote) fs.writeFileSync(file, JSON.stringify(report, null, 2), 'utf8');
    if (report.failures.length === 0) {
      console.log(`[ghx] test failures: none${report.report ? ` (${report.report})` : ''}`);
      if (wrote) console.log(`[ghx] wrote ${file}`);
      return 0;
    }
    console.log(`[ghx] test failures: ${report.failures.length} in ${report.report}`);
    for (const failure of report.failures) {
      console.log(`  ${failure.issueTitle}${failure.observed ? ` | ${failure.observed}` : ''}`);
    }
    if (wrote) console.log(`[ghx] wrote ${file}`);
    return 0;
  }

  if (command === 'tests' && sub === 'status') {
    let ops;
    if (flags.all) {
      if (!flags.status) fail('tests status --all needs --status "<Status>"');
      ops = phase.buildTestStatusAllOps(runDir, flags.status);
    } else if (flags.sets.length > 0) {
      const updates = flags.sets.map((value) => {
        const at = value.indexOf('=');
        if (at === -1) fail(`tests status --set expects "<id>=<Status>", got: ${value}`);
        return { key: value.slice(0, at).trim(), status: value.slice(at + 1).trim() };
      });
      ops = phase.buildTestStatusBatchOps(runDir, updates);
    } else {
      if (!flags.id) fail('tests status needs --id <n|review:id>, --set "<id>=<Status>" or --all');
      if (!flags.status) fail('tests status needs --status "<Status>"');
      ops = phase.buildTestStatusOps(runDir, flags.id, flags.status);
    }
    if (ops.length === 0) {
      console.log('[ghx] tests status: no matching testcase — nothing to update');
      return 0;
    }
    return execute({
      label: 'test-status',
      runDir,
      ops,
      flags,
      runId: ctx.runId,
      repo: ctx.repo,
      project: ctx.board,
    });
  }

  fail(`unknown command: ${command} ${sub || ''}`);
}

main().catch((error) => {
  console.error(`[ghx] ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
});
