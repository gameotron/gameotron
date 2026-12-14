// Plain node:test suite (no dependencies): node --test test
// Verifies the pure parsing/merge helpers used by the ghx phase builders.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  allTestcaseRefs,
  buildCheckpointOps,
  buildCommitOps,
  buildTestFailureOps,
  buildTestIssueOps,
  buildTestStatusAllOps,
  buildTestStatusBatchOps,
  buildTestStatusOps,
  mergeReadmeContent,
  parseBuglist,
  parseConcepts,
  parseExpertScores,
  parseFailedTests,
  parseJuiceGaps,
  parseReviewCaseRefs,
  parseScoringTable,
  parseTestcaseRefs,
  parseWinner,
  README_START,
  README_END,
  testFailuresReport,
} from '../dist/phase.js';

test('mergeReadmeContent creates a block for a missing README', () => {
  const merged = mergeReadmeContent(null, 'My game');
  assert.equal(merged, `${README_START}\nMy game\n${README_END}\n`);
});

test('mergeReadmeContent appends when no markers exist', () => {
  const merged = mergeReadmeContent('# Repo\n', 'My game');
  assert.match(merged, /^# Repo\n\n<!-- GAMEOTRON:DESCRIPTION:START -->\nMy game\n<!-- GAMEOTRON:DESCRIPTION:END -->\n$/);
});

test('mergeReadmeContent replaces the block and keeps outer content', () => {
  const current = `# Repo\n\n${README_START}\nold text\n${README_END}\n\nFooter\n`;
  const merged = mergeReadmeContent(current, 'new text');
  assert.equal(merged, `# Repo\n\n${README_START}\nnew text\n${README_END}\n\nFooter\n`);
});

test('mergeReadmeContent is idempotent', () => {
  const once = mergeReadmeContent('# Repo\n', 'same');
  const twice = mergeReadmeContent(once, 'same');
  assert.equal(once, twice);
});

test('parseConcepts reads numbered lines and hook prefix', () => {
  const text = ['THEME: x', '', '1. Sleigh Drift Derby: a racer', '2. Present Panic: a launcher', ''].join('\n');
  const concepts = parseConcepts(text);
  assert.equal(concepts.length, 2);
  assert.equal(concepts[0].n, 1);
  assert.equal(concepts[0].hookLine, 'Sleigh Drift Derby');
});

test('parseExpertScores reads all three scores and notes', () => {
  const text = [
    'CONCEPT #1',
    'HOOK: 5',
    'TOUCH-FRIENDLINESS: 4',
    'THEME INTEGRATION: 3',
    'EXPERT NOTES: Solid hook.',
    '',
    'CONCEPT #2',
    'HOOK: 2',
    'TOUCH-FRIENDLINESS: 2',
    'THEME INTEGRATION: 1',
    'EXPERT NOTES: Weak.',
  ].join('\n');
  const scores = parseExpertScores(text);
  assert.deepEqual(scores[1], { hook: 5, touch: 4, theme: 3, notes: 'Solid hook.' });
  assert.equal(scores[2].hook, 2);
});

test('parseScoringTable and parseWinner', () => {
  const text = [
    '| Concept | Hook | Touch | Theme | Total | Rank |',
    '|---------|------|-------|-------|-------|------|',
    '| #1  Sleigh Drift | 5 | 5 | 5 | 5.00 | 1 |',
    '| #20 Mad Party    | 4 | 2 | 5 | 3.95 | 10 |',
    '',
    'WINNING CONCEPT: #1',
  ].join('\n');
  const rows = parseScoringTable(text);
  assert.deepEqual(rows[1], { total: 5, rank: 1 });
  assert.deepEqual(rows[20], { total: 3.95, rank: 10 });
  assert.equal(parseWinner(text), 1);
});

test('parseBuglist groups blocks and ignores FIXED BUGS', () => {
  const text = [
    'Header',
    '[HIGH] Music silent: details',
    '   Location: index.html:1',
    '[LOW] Typo: details',
    'FIXED BUGS:',
    '[CRITICAL] Already fixed',
  ].join('\n');
  const bugs = parseBuglist(text);
  assert.equal(bugs.length, 2);
  assert.equal(bugs[0].severity, 'HIGH');
  assert.equal(bugs[0].title, '[HIGH] Music silent: details');
  assert.match(bugs[0].block, /Location: index\.html:1/);
  assert.equal(bugs[1].severity, 'LOW');
});

test('parseJuiceGaps accepts array and {gaps} shape', () => {
  assert.deepEqual(parseJuiceGaps('[{"title":"a","body":"b"}]'), [{ title: 'a', body: 'b' }]);
  assert.deepEqual(parseJuiceGaps('{"gaps":[{"title":"c"}]}'), [{ title: 'c', body: '' }]);
});

function makeRunDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghx-test-'));
  const runDir = path.join(dir, '20260101_120000');
  fs.mkdirSync(runDir);
  fs.writeFileSync(path.join(runDir, 'theme.txt'), 'Sleigh Dash\n', 'utf8');
  fs.writeFileSync(
    path.join(runDir, 'testcases.txt'),
    [
      '# testcases.txt',
      '# SECTION: STANDARD',
      '1. Page loads without crash | EXPECT: no uncaught exception | VIEWPORT: all',
      '',
      '2. Title screen renders Start + How to Play | EXPECT: both hit targets visible | VIEWPORT: all',
    ].join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(runDir, 'review_cases.txt'),
    [
      'near-miss-once | near miss bonus awarded once | EXPECT: score increases by 50',
      'OBSOLETE: pause-resume | pause and resume | EXPECT: state returns to playing',
    ].join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(runDir, 'test_report_20260101_130000.txt'),
    [
      'VIEWPORTS: desktop (tablet, mobile not requested)',
      '1. Page loads without crash — PASS — canvas present',
      '2. Title screen renders Start + How to Play — FAIL — Start button missing at 800x600',
      '3. Navigate Title -> Pause -> Resume — BLOCKED — pause menu not found',
      'executed 3/3 tests (1 PASS, 1 FAIL, 1 BLOCKED)',
    ].join('\n'),
    'utf8'
  );
  // Failure screenshot for failing case 2 (captured by the harness).
  fs.writeFileSync(path.join(runDir, 'screenshot_20260101_130000_2.png'), 'png', 'utf8');
  fs.writeFileSync(path.join(runDir, 'index.html'), '<html></html>\n', 'utf8');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return runDir;
}

test('parseTestcaseRefs / parseReviewCaseRefs keep stable keys and sources', (t) => {
  const runDir = makeRunDir(t);

  const cases = parseTestcaseRefs(runDir);
  assert.equal(cases.length, 2);
  assert.deepEqual(cases[0], {
    key: '1',
    title: 'Test 1: Page loads without crash',
    body: '1. Page loads without crash | EXPECT: no uncaught exception | VIEWPORT: all',
    source: 'puppeteer_agent',
  });

  const review = parseReviewCaseRefs(runDir);
  assert.equal(review.length, 1, 'OBSOLETE lines are skipped');
  assert.equal(review[0].key, 'review:near-miss-once');
  assert.equal(review[0].title, 'Review near-miss-once: near miss bonus awarded once');
  assert.equal(review[0].source, 'review_agent');

  assert.equal(allTestcaseRefs(runDir).length, 3);
});

test('buildTestIssueOps creates one Test-typed issue per testcase', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildTestIssueOps(runDir);

  assert.equal(ops[0].op, 'repo.ensure');
  assert.equal(ops[0].repo, 'gameotron-20260101_120000-sleigh-dash');
  assert.equal(ops[1].op, 'project.ensure');
  assert.equal(ops[1].title, 'Gameotron Konzepte 20260101_120000 · Sleigh Dash');

  const issues = ops.filter((op) => op.op === 'issue.ensure');
  assert.equal(issues.length, 3);
  assert.deepEqual(issues.map((op) => op.title), [
    'Test 1: Page loads without crash',
    'Test 2: Title screen renders Start + How to Play',
    'Review near-miss-once: near miss bonus awarded once',
  ]);
  for (const op of issues) {
    assert.equal(op.issueType, 'Test');
    assert.equal(op.issueTypeFallback, 'Task');
    assert.equal(op.titleFallbackPrefix, 'Test - ');
    assert.deepEqual(op.altTitles, [`Test - ${op.title}`]);
    assert.equal(op.repo, 'gameotron-20260101_120000-sleigh-dash');
    assert.equal(op.addToProject, 'Gameotron Konzepte 20260101_120000 · Sleigh Dash');
    assert.deepEqual(op.labels, ['test']);
    assert.match(op.body, /Testcase: (1|2|review:near-miss-once)/);
    assert.match(op.body, /Quelle: (puppeteer_agent|review_agent)/);
  }
});

test('buildTestStatusOps resolves numeric and review keys to issue titles', (t) => {
  const runDir = makeRunDir(t);

  assert.deepEqual(buildTestStatusOps(runDir, '2', 'In Progress'), [
    {
      op: 'issue.status',
      project: 'Gameotron Konzepte 20260101_120000 · Sleigh Dash',
      title: 'Test 2: Title screen renders Start + How to Play',
      status: 'In Progress',
      altTitles: ['Test - Test 2: Title screen renders Start + How to Play'],
    },
  ]);
  assert.equal(
    buildTestStatusOps(runDir, '#review:near-miss-once', 'Done')[0].title,
    'Review near-miss-once: near miss bonus awarded once'
  );
  assert.equal(
    buildTestStatusOps(runDir, 'near-miss-once', 'Done')[0].title,
    'Review near-miss-once: near miss bonus awarded once',
    'the review: prefix is optional'
  );
  assert.throws(() => buildTestStatusOps(runDir, '99', 'Done'), /not found/);
});

test('buildTestStatusBatchOps and buildTestStatusAllOps batch one op per case', (t) => {
  const runDir = makeRunDir(t);

  const batch = buildTestStatusBatchOps(runDir, [
    { key: '1', status: 'Done' },
    { key: 'does-not-exist', status: 'Done' },
    { key: 'review:near-miss-once', status: 'Todo' },
  ]);
  assert.equal(batch.length, 2, 'unknown keys are skipped, not fatal');
  assert.deepEqual(batch.map((op) => [op.title, op.status]), [
    ['Test 1: Page loads without crash', 'Done'],
    ['Review near-miss-once: near miss bonus awarded once', 'Todo'],
  ]);
  assert.deepEqual(batch.map((op) => op.altTitles), [
    ['Test - Test 1: Page loads without crash'],
    ['Test - Review near-miss-once: near miss bonus awarded once'],
  ]);

  const all = buildTestStatusAllOps(runDir, 'In Progress');
  assert.equal(all.length, 3);
  assert.ok(all.every((op) => op.status === 'In Progress'));
});

test('parseFailedTests reads only FAIL lines of the latest report', (t) => {
  const runDir = makeRunDir(t);
  const failures = parseFailedTests(runDir);

  assert.equal(failures.length, 1);
  assert.equal(failures[0].key, '2');
  assert.equal(failures[0].issueTitle, 'Bug: Test 2: Title screen renders Start + How to Play');
  assert.equal(failures[0].expected, 'both hit targets visible');
  assert.equal(failures[0].observed, 'Start button missing at 800x600');
  assert.equal(failures[0].reportFile, 'test_report_20260101_130000.txt');
  assert.equal(failures[0].screenshot, 'screenshot_20260101_130000_2.png');

  assert.equal(testFailuresReport(runDir).failures.length, 1);
});

test('buildTestFailureOps creates one Bug-typed issue per failed test', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildTestFailureOps(runDir);

  assert.equal(ops[0].op, 'repo.ensure');
  assert.equal(ops[1].op, 'project.ensure');
  const issues = ops.filter((op) => op.op === 'issue.ensure');
  assert.equal(issues.length, 1);
  assert.equal(issues[0].title, 'Bug: Test 2: Title screen renders Start + How to Play');
  assert.equal(issues[0].issueType, 'Bug');
  assert.deepEqual(issues[0].labels, ['bug']);
  assert.equal(issues[0].addToProject, 'Gameotron Konzepte 20260101_120000 · Sleigh Dash');
  assert.match(issues[0].body, /EXPECT: both hit targets visible/);
  assert.match(issues[0].body, /Observed: Start button missing at 800x600/);
  assert.match(
    issues[0].body,
    /Screenshot: \[screenshot_20260101_130000_2\.png\]\(https:\/\/github\.com\/[^)]*\/gameotron-20260101_120000-sleigh-dash\/blob\/main\/screenshot_20260101_130000_2\.png\)/
  );
});

test('checkpoint C includes the failed-test Bug issues', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildCheckpointOps(runDir, 'C');
  const issues = ops.filter((op) => op.op === 'issue.ensure');
  assert.equal(issues.length, 1);
  assert.equal(issues[0].issueType, 'Bug');
  const reset = ops.find((op) => op.op === 'issue.status');
  assert.equal(reset.title, issues[0].title);
  assert.equal(reset.status, 'Todo');
  const shot = ops.find((op) => op.op === 'file.commit' && op.path === 'screenshot_20260101_130000_2.png');
  assert.ok(shot, 'checkpoint C commits the failure screenshot');
});

test('buildTestIssueOps links the failure screenshot after a harness pass', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildTestIssueOps(runDir);
  const issues = ops.filter((op) => op.op === 'issue.ensure');
  const failing = issues.find((op) => op.title === 'Test 2: Title screen renders Start + How to Play');
  const passing = issues.find((op) => op.title === 'Test 1: Page loads without crash');

  assert.match(
    failing.body,
    /Screenshot: \[screenshot_20260101_130000_2\.png\]\(https:\/\/github\.com\/[^)]*\/blob\/main\/screenshot_20260101_130000_2\.png\)/
  );
  assert.doesNotMatch(passing.body, /Screenshot:/);
});

test('screenshot evidence URL resolves against the run repository', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildTestFailureOps(runDir);
  const issue = ops.find((op) => op.op === 'issue.ensure');
  assert.match(issue.body, /\/gameotron-20260101_120000-sleigh-dash\/blob\/main\/screenshot_/);
});

test('buildCommitOps uses a custom message for per-fix commits', (t) => {
  const runDir = makeRunDir(t);
  const ops = buildCommitOps(runDir, ['index.html'], 'Fix [HIGH] Music silent');
  const commit = ops.find((op) => op.op === 'file.commit');
  assert.equal(commit.message, 'Fix [HIGH] Music silent');
  assert.equal(commit.path, 'index.html');
});
