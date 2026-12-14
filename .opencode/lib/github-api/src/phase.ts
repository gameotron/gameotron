// Phase builders: turn run-folder artifacts into a publish queue.
//
// Everything in this module is pure (fs reads + string parsing only) so the
// `ghx` CLI can build a queue with `--dry-run` WITHOUT loading the GitHub
// client (which requires credentials at import time).

import fs from 'node:fs';
import path from 'node:path';

import type { PublishOp, PublishSummary } from './publisher.js';

export const README_START = '<!-- GAMEOTRON:DESCRIPTION:START -->';
export const README_END = '<!-- GAMEOTRON:DESCRIPTION:END -->';

export interface RunContext {
  runDir: string;
  runId: string;
  theme: string;
  slug: string;
  owner: string;
  repo: string;
  board: string;
  date: string;
}

export interface Concept {
  n: number;
  text: string;
  hookLine: string;
}

export interface ExpertScore {
  hook: number | null;
  touch: number | null;
  theme: number | null;
  notes: string;
}

export interface ScoringRow {
  total: number;
  rank: number;
}

export interface ParsedBug {
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  block: string;
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;

export function deriveRun(runDir: string): RunContext {
  const abs = path.resolve(runDir);
  const runId = path.basename(abs);
  if (!/^\d{8}_\d{6}$/.test(runId)) {
    throw new Error(`run folder must end with YYYYMMDD_HHMMSS: ${abs}`);
  }

  let theme = '';
  const themeFile = path.join(abs, 'theme.txt');
  if (fs.existsSync(themeFile)) {
    theme = fs.readFileSync(themeFile, 'utf8').replace(/^\uFEFF/, '').trim();
  }

  const slug = theme
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const repo = slug ? `gameotron-${runId}-${slug}` : `gameotron-${runId}`;
  const board = theme
    ? `Gameotron Konzepte ${runId} · ${theme}`
    : `Gameotron Konzepte ${runId}`;
  const date = `${runId.slice(0, 4)}-${runId.slice(4, 6)}-${runId.slice(6, 8)}`;

  return {
    runDir: abs,
    runId,
    theme,
    slug,
    owner: process.env.GITHUB_OWNER || '',
    repo,
    board,
    date,
  };
}

export function parseConcepts(text: string): Concept[] {
  const concepts: Concept[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^(\d{1,2})\.\s+(.+)$/);
    if (!match) continue;
    const body = match[2].trim();
    const hookLine = (body.split(':')[0] || body).slice(0, 60).trim();
    concepts.push({ n: parseInt(match[1], 10), text: body, hookLine });
  }
  return concepts;
}

export function parseExpertScores(text: string): Record<number, ExpertScore> {
  const scores: Record<number, ExpertScore> = {};
  const parts = text.split(/CONCEPT #(\d+)/);
  for (let i = 1; i < parts.length; i += 2) {
    const n = parseInt(parts[i], 10);
    const block = parts[i + 1] || '';
    const grab = (key: string): number | null => {
      const m = block.match(new RegExp(`${key}:\\s*(\\d)`));
      return m ? parseInt(m[1], 10) : null;
    };
    const notesMatch = block.match(/EXPERT NOTES:\s*([\s\S]*?)(?=\n\s*CONCEPT #|\nEND OF|$)/);
    scores[n] = {
      hook: grab('HOOK'),
      touch: grab('TOUCH-FRIENDLINESS'),
      theme: grab('THEME INTEGRATION'),
      notes: (notesMatch ? notesMatch[1] : '').trim().replace(/\s*\n\s*/g, ' '),
    };
  }
  return scores;
}

export function parseScoringTable(text: string): Record<number, ScoringRow> {
  const rows: Record<number, ScoringRow> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(
      /^\|\s*#(\d+)\s+[^|]*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|/
    );
    if (!match) continue;
    rows[parseInt(match[1], 10)] = {
      total: parseFloat(match[5]),
      rank: parseInt(match[6], 10),
    };
  }
  return rows;
}

export function parseWinner(text: string): number | null {
  const match = text.match(/WINNING CONCEPT:\s*#(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

export function parseBuglist(text: string): ParsedBug[] {
  // Everything after "FIXED BUGS:" belongs to an earlier batch.
  const relevant = text.split('FIXED BUGS:')[0];
  const lines = relevant.split(/\r?\n/);
  const starts: number[] = [];
  lines.forEach((line, index) => {
    if (/^\[(CRITICAL|HIGH|MEDIUM|LOW)\]/.test(line)) starts.push(index);
  });

  const bugs: ParsedBug[] = [];
  for (let k = 0; k < starts.length; k++) {
    const start = starts[k];
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    const block = lines.slice(start, end).join('\n').replace(/\s+$/, '');
    const match = block.match(/^\[(CRITICAL|HIGH|MEDIUM|LOW)\]\s*([^\n]*)/);
    if (!match) continue;
    const severity = match[1] as ParsedBug['severity'];
    const title = `[${severity}] ${match[2].trim()}`.replace(/\s+/g, ' ').slice(0, 200);
    bugs.push({ severity, title, block });
  }
  return bugs;
}

export function mergeReadmeContent(
  current: string | null,
  description: string,
  startMarker = README_START,
  endMarker = README_END
): string {
  const block = `${startMarker}\n${description.replace(/\s+$/, '')}\n${endMarker}`;
  if (!current) return `${block}\n`;

  const start = current.indexOf(startMarker);
  const end = current.indexOf(endMarker);
  if (start !== -1 && end !== -1 && start < end) {
    const before = current.slice(0, start);
    const after = current.slice(end + endMarker.length);
    return `${before}${block}${after}`;
  }

  return `${current.replace(/\s+$/, '')}\n\n${block}\n`;
}

function readRequired(runDir: string, file: string): string {
  const full = path.join(runDir, file);
  if (!fs.existsSync(full)) throw new Error(`missing input file: ${file}`);
  const text = fs.readFileSync(full, 'utf8');
  if (!text.trim()) throw new Error(`input file is empty: ${file}`);
  return text;
}

function readOptional(runDir: string, file: string): string | null {
  const full = path.join(runDir, file);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

function listRunFiles(runDir: string, exact: string[], prefixes: string[]): string[] {
  const present = fs.readdirSync(runDir);
  return present
    .filter((file) => exact.includes(file) || prefixes.some((p) => file.startsWith(p)))
    .sort();
}

function commitOp(runDir: string, repo: string, file: string, message: string, optional = false): PublishOp {
  return {
    op: 'file.commit',
    repo,
    path: file,
    source: path.join(runDir, file),
    message,
    optional,
  };
}

// ---------------------------------------------------------------------------
// Phase 2: concepts, scores, selected concept
// ---------------------------------------------------------------------------

export function buildConceptsOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const conceptsText = readRequired(runDir, 'concepts.txt');
  const reviewText = readRequired(runDir, 'concepts_with_review.txt');
  const selectedText = readRequired(runDir, 'selected_concept.txt');

  const concepts = parseConcepts(conceptsText);
  if (concepts.length !== 20) {
    throw new Error(`expected 20 concepts in concepts.txt, parsed ${concepts.length}`);
  }
  const scores = parseExpertScores(reviewText);
  const totals = parseScoringTable(selectedText);
  const winner = parseWinner(selectedText) ?? 1;

  const ops: PublishOp[] = [
    { op: 'repo.ensure', repo: ctx.repo },
    { op: 'project.ensure', title: ctx.board },
  ];

  const fields: Array<['NUMBER' | 'TEXT', string]> = [
    ['NUMBER', 'HOOK'],
    ['NUMBER', 'TOUCH-FRIENDLINESS'],
    ['NUMBER', 'THEME INTEGRATION'],
    ['TEXT', 'EXPERT NOTES'],
    ['NUMBER', 'TOTAL SCORE'],
    ['NUMBER', 'RANK'],
  ];
  for (const [dataType, name] of fields) {
    ops.push({ op: 'project.field.ensure', project: ctx.board, name, dataType });
  }

  for (const concept of concepts) {
    const nn = String(concept.n).padStart(2, '0');
    ops.push({
      op: 'draft.ensure',
      project: ctx.board,
      title: `Konzept ${nn}: ${concept.hookLine}`,
      titlePrefix: `Konzept ${nn}:`,
      body: concept.text,
    });
  }

  for (const concept of concepts) {
    const nn = String(concept.n).padStart(2, '0');
    const score = scores[concept.n] || { hook: null, touch: null, theme: null, notes: '' };
    const row = totals[concept.n] || { total: 0, rank: 0 };
    const values: Array<[string, string | number, 'number' | 'text']> = [
      ['HOOK', score.hook ?? 0, 'number'],
      ['TOUCH-FRIENDLINESS', score.touch ?? 0, 'number'],
      ['THEME INTEGRATION', score.theme ?? 0, 'number'],
      ['EXPERT NOTES', score.notes, 'text'],
      ['TOTAL SCORE', row.total, 'number'],
      ['RANK', row.rank, 'number'],
    ];
    for (const [field, value, valueType] of values) {
      ops.push({
        op: 'item.field.set',
        project: ctx.board,
        titlePrefix: `Konzept ${nn}:`,
        field,
        value,
        valueType,
      });
    }
  }

  for (const [file, message] of [
    ['concepts.txt', `Add ideation concepts (run ${ctx.runId})`],
    ['concepts_with_review.txt', `Add expert review scores (run ${ctx.runId})`],
    ['selected_concept.txt', `Add selected concept (run ${ctx.runId})`],
  ] as const) {
    ops.push(commitOp(runDir, ctx.repo, file, message));
  }

  const titleMatch = selectedText.match(/CONCEPT TITLE:\s*(.+)/);
  const selectedTitle = titleMatch ? titleMatch[1].trim() : `Concept #${winner}`;
  const attachments = [
    selectedText,
    '---',
    `Anhänge (im Repo ${ctx.repo}, committet von projects_agent):`,
    '- selected_concept.txt  (diese Datei)',
    `  https://github.com/${ctx.owner}/${ctx.repo}/blob/main/selected_concept.txt`,
    '- concepts.txt (20 Ideation-Konzepte)',
    `  https://github.com/${ctx.owner}/${ctx.repo}/blob/main/concepts.txt`,
    '- concepts_with_review.txt (Experten-Scores)',
    `  https://github.com/${ctx.owner}/${ctx.repo}/blob/main/concepts_with_review.txt`,
    '---',
    `Quelle: evaluation_agent · Run: ${ctx.runId} · Status: Selected`,
    '',
  ].join('\n');

  ops.push({
    op: 'draft.ensure',
    project: ctx.board,
    title: `Ausgewähltes Konzept: ${selectedTitle}`,
    titlePrefix: 'Ausgewähltes Konzept:',
    body: attachments,
  });

  const winnerNN = String(winner).padStart(2, '0');
  ops.push({
    op: 'item.archive',
    project: ctx.board,
    titlePrefix: 'Konzept ',
    keepPrefixes: [`Konzept ${winnerNN}:`],
  });
  ops.push({
    op: 'draft.convert',
    project: ctx.board,
    repo: ctx.repo,
    titlePrefix: `Konzept ${winnerNN}:`,
  });

  return ops;
}

// ---------------------------------------------------------------------------
// Checkpoints A-E (artifacts)
// ---------------------------------------------------------------------------

export type Checkpoint = 'A' | 'B' | 'C' | 'D' | 'E';

const CHECKPOINT_FILES: Record<Checkpoint, { exact: string[]; prefixes: string[] }> = {
  A: { exact: ['gdd.md', 'audio_direction.txt', 'visual_direction.txt'], prefixes: [] },
  B: { exact: ['index.html'], prefixes: [] },
  C: {
    exact: ['testcases.txt'],
    prefixes: ['buglist_', 'runtime_errors_', 'test_report_', 'screenshot_'],
  },
  D: { exact: ['index.html'], prefixes: ['buglist_'] },
  E: { exact: ['index.html'], prefixes: [] },
};

const DESIGN_DRAFTS: Array<{ file: string; prefix: string; source: string }> = [
  { file: 'gdd.md', prefix: 'GDD:', source: 'gdd_agent' },
  { file: 'audio_direction.txt', prefix: 'Audio Direction:', source: 'audio_agent' },
  { file: 'visual_direction.txt', prefix: 'Visual Direction:', source: 'visual_agent' },
];

export function buildCheckpointOps(runDir: string, checkpoint: Checkpoint): PublishOp[] {
  const ctx = deriveRun(runDir);
  const spec = CHECKPOINT_FILES[checkpoint];
  if (!spec) throw new Error(`unknown checkpoint: ${checkpoint}`);

  const files = listRunFiles(runDir, spec.exact, spec.prefixes);
  const bugs =
    checkpoint === 'C'
      ? listRunFiles(runDir, [], ['buglist_']).flatMap((file) =>
          parseBuglist(fs.readFileSync(path.join(runDir, file), 'utf8')).map((bug) => ({
            ...bug,
            file,
          }))
        )
      : [];
  const drafts =
    checkpoint === 'A'
      ? DESIGN_DRAFTS.filter((draft) => files.includes(draft.file))
      : [];
  const failures = checkpoint === 'C' ? parseFailedTests(runDir) : [];

  if (files.length === 0 && bugs.length === 0 && failures.length === 0) {
    return [];
  }

  const ops: PublishOp[] = [{ op: 'repo.ensure', repo: ctx.repo }];
  if (drafts.length > 0 || bugs.length > 0 || failures.length > 0) {
    ops.push({ op: 'project.ensure', title: ctx.board });
  }

  for (const file of files) {
    const message =
      file === 'index.html'
        ? `Update index.html (checkpoint ${checkpoint}, run ${ctx.runId})`
        : `Update ${file} (checkpoint ${checkpoint}, run ${ctx.runId})`;
    ops.push(commitOp(runDir, ctx.repo, file, message));
  }

  for (const draft of drafts) {
    const content = fs.readFileSync(path.join(runDir, draft.file), 'utf8');
    let title = `${draft.prefix} ${ctx.date}`;
    if (draft.file === 'gdd.md') {
      const heading = content.match(/^#\s+(.+)$/m);
      title = `${draft.prefix} ${heading ? heading[1].trim() : ctx.date}`;
    }
    ops.push({
      op: 'draft.ensure',
      project: ctx.board,
      title,
      titlePrefix: draft.prefix,
      body: `${content}\n---\nQuelle: ${draft.source} · Run: ${ctx.runId} · Status: Published\n`,
    });
  }

  const labelColors: Record<string, string> = {
    CRITICAL: 'd73a4a',
    HIGH: 'e99695',
    MEDIUM: 'fbca04',
    LOW: '0e8a16',
  };
  for (const bug of bugs) {
    ops.push({
      op: 'issue.ensure',
      repo: ctx.repo,
      title: bug.title,
      body: `${bug.block}\n\n---\nQuelle: review_agent · Run: ${ctx.runId} · Buglist: ${bug.file}\n`,
      labels: [bug.severity],
      labelColors,
      addToProject: ctx.board,
    });
  }

  for (const failure of failures) {
    ops.push(testFailureOp(ctx, failure));
    // A re-failing test may reuse a Bug issue that is already Done from an
    // earlier cycle — put it back to Todo until bugfix_agent starts on it.
    ops.push({
      op: 'issue.status',
      project: ctx.board,
      title: failure.issueTitle,
      status: 'Todo',
    });
  }

  return ops;
}

// ---------------------------------------------------------------------------
// Juice, deployment, generic commits, board status
// ---------------------------------------------------------------------------

interface JuiceGap {
  title: string;
  body?: string;
}

export function parseJuiceGaps(text: string): JuiceGap[] {
  const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as JuiceGap[] | { gaps?: JuiceGap[] };
  const gaps = Array.isArray(parsed) ? parsed : parsed.gaps || [];
  return gaps
    .filter((gap) => gap && typeof gap.title === 'string' && gap.title.trim())
    .map((gap) => ({ title: gap.title.trim(), body: gap.body || '' }));
}

export function buildJuicePlanOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const gapsText = readRequired(runDir, 'juice_gaps.json');
  const gaps = parseJuiceGaps(gapsText);
  if (gaps.length === 0) throw new Error('juice_gaps.json contains no gaps');

  const ops: PublishOp[] = [
    { op: 'repo.ensure', repo: ctx.repo },
    { op: 'project.ensure', title: ctx.board },
  ];
  for (const gap of gaps) {
    const title = gap.title.startsWith('[JUICE]') ? gap.title : `[JUICE] ${gap.title}`;
    ops.push({
      op: 'issue.ensure',
      repo: ctx.repo,
      title,
      body: `${gap.body}\n\n---\nQuelle: juice_agent · Run: ${ctx.runId} · Status: Todo\n`,
      labels: ['juice'],
      labelColors: { juice: 'ff9f1c' },
      labelDescriptions: { juice: 'game-feel polish (juice_agent)' },
      addToProject: ctx.board,
    });
  }
  if (fs.existsSync(path.join(runDir, 'juice_gaps.txt'))) {
    ops.push(commitOp(runDir, ctx.repo, 'juice_gaps.txt', `Add juice_gaps.txt (run ${ctx.runId})`));
  }
  return ops;
}

export const DEPLOY_ACTIONS: Array<[string, string]> = [
  [
    '[DEPLOY] Create build/ folder and stage index.html',
    'Copy the final juiced index.html into run folder build/ as the upload payload. Source: deployment_agent steps 1-2.',
  ],
  [
    '[DEPLOY] Verify description.txt and repo README.md',
    'Verify the Phase-4 description.txt scaffold against the final index.html (refresh changed facts only; generate fully if missing) and mirror it into the README. Source: deployment_agent step 3.',
  ],
  [
    '[DEPLOY] Verify Butler authentication (butler status)',
    'Run `butler status` with $BUTLER_API_KEY to confirm auth before any push. Source: deployment_agent step 4.',
  ],
  [
    '[DEPLOY] Upload game to itch.io via Butler push',
    '`butler push build/ <user>/<project>:html5` - REQUIRES EXPLICIT USER CONFIRMATION, never runs without it. Source: deployment_agent step 5.',
  ],
  [
    '[DEPLOY] Write butler-log.txt with upload result',
    'Record the butler push output/exit code in butler-log.txt. Source: deployment_agent step 6.',
  ],
  ['[DEPLOY] Create tags.txt', 'Recommended itch.io tags for the game. Source: deployment_agent step 7.'],
  [
    '[DEPLOY] Push output files to the GitHub repo',
    'commitFile build/index.html, description.txt, tags.txt, butler-log.txt and sync README.md. Source: deployment_agent step 8.',
  ],
];

export function buildDeployIssueOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const ops: PublishOp[] = [
    { op: 'repo.ensure', repo: ctx.repo },
    { op: 'project.ensure', title: ctx.board },
  ];
  for (const [title, body] of DEPLOY_ACTIONS) {
    ops.push({
      op: 'issue.ensure',
      repo: ctx.repo,
      title,
      body: `${body}\n\n---\nQuelle: deployment_agent · Run: ${ctx.runId} · Status: Todo\n`,
      labels: ['deployment'],
      labelColors: { deployment: '1d76db' },
      labelDescriptions: { deployment: 'itch.io deployment actions (deployment_agent)' },
      addToProject: ctx.board,
    });
  }
  return ops;
}

export function buildDeployPushOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const files = ['build/index.html', 'description.txt', 'tags.txt', 'butler-log.txt'];
  const ops: PublishOp[] = [{ op: 'repo.ensure', repo: ctx.repo }];
  if (fs.existsSync(path.join(runDir, 'description.txt'))) {
    ops.push({
      op: 'readme.sync',
      repo: ctx.repo,
      source: path.join(runDir, 'description.txt'),
      message: `Sync README from description.txt (run ${ctx.runId})`,
    });
  }
  for (const file of files) {
    if (!fs.existsSync(path.join(runDir, file))) continue;
    ops.push(commitOp(runDir, ctx.repo, file, `Add ${file} (run ${ctx.runId})`));
  }
  return ops;
}

export function buildCommitOps(runDir: string, files: string[], message?: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const ops: PublishOp[] = [{ op: 'repo.ensure', repo: ctx.repo }];
  for (const file of files) {
    if (!fs.existsSync(path.join(runDir, file))) continue;
    ops.push(commitOp(runDir, ctx.repo, file, message || `Update ${file} (run ${ctx.runId})`));
  }
  return ops;
}

export interface StatusUpdate {
  title: string;
  status: string;
}

export function buildBoardStatusOps(runDir: string, updates: StatusUpdate[]): PublishOp[] {
  const ctx = deriveRun(runDir);
  return updates.map((update) => ({
    op: 'issue.status',
    project: ctx.board,
    title: update.title,
    status: update.status,
  }));
}

/**
 * Start a tracked piece of work: ensure the draft issue exists (e.g. the
 * "Audio Direction:" / "Visual Direction:" drafts, which are otherwise only
 * created at checkpoint A) and set its Status to "In Progress" in ONE queue.
 * The same exact title must be used with `buildBoardStatusOps(..., 'Done')`
 * when the work finishes.
 */
export function buildBoardBeginOps(runDir: string, title: string, body?: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  return [
    {
      op: 'draft.ensure',
      project: ctx.board,
      title,
      titlePrefix: title,
      body: body ?? `Work started (run ${ctx.runId}).\n`,
    },
    { op: 'issue.status', project: ctx.board, title, status: 'In Progress' },
  ];
}

// ---------------------------------------------------------------------------
// Test issues (one real "Test"-typed issue per testcase)
// ---------------------------------------------------------------------------

export interface TestCaseRef {
  /** Stable reference: numeric testcase ID or `review:<case-id>`. */
  key: string;
  title: string;
  body: string;
  source: 'puppeteer_agent' | 'review_agent';
}

function truncateTitle(text: string, max = 200): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

function readCaseLines(runDir: string, file: string): string[] {
  const full = path.join(runDir, file);
  if (!fs.existsSync(full)) return [];
  return fs
    .readFileSync(full, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/**
 * Parse `testcases.txt` (one numbered test case per line).
 */
export function parseTestcaseRefs(runDir: string): TestCaseRef[] {
  const cases: TestCaseRef[] = [];
  for (const line of readCaseLines(runDir, 'testcases.txt')) {
    const match = line.match(/^(\d+)\.\s*(.+)$/);
    if (!match) continue;
    const id = match[1];
    const rest = match[2].trim();
    const steps = (rest.split('|')[0] || rest).trim();
    if (!steps) continue;
    cases.push({
      key: id,
      title: truncateTitle(`Test ${id}: ${steps}`),
      body: line,
      source: 'puppeteer_agent',
    });
  }
  return cases;
}

/**
 * Parse `review_cases.txt` (`<ID> | <what to verify> | EXPECT: ...`).
 */
export function parseReviewCaseRefs(runDir: string): TestCaseRef[] {
  const cases: TestCaseRef[] = [];
  for (const line of readCaseLines(runDir, 'review_cases.txt')) {
    if (/^OBSOLETE:/i.test(line)) continue;
    const parts = line.split('|');
    if (parts.length < 2) continue;
    const id = parts[0].trim();
    const what = parts[1].trim();
    if (!id || !what) continue;
    cases.push({
      key: `review:${id}`,
      title: truncateTitle(`Review ${id}: ${what}`),
      body: line,
      source: 'review_agent',
    });
  }
  return cases;
}

export function allTestcaseRefs(runDir: string): TestCaseRef[] {
  return [...parseTestcaseRefs(runDir), ...parseReviewCaseRefs(runDir)];
}

/** Title prefix used when the native "Test" issue type is unavailable. */
export const TEST_ISSUE_TITLE_PREFIX = 'Test - ';

/**
 * Create one real issue per testcase (idempotent by title) and add it to the
 * run board. Call this right after testcases.txt/review_cases.txt are
 * generated, BEFORE the tests execute.
 *
 * Preferred: native issue type "Test". When the PAT cannot create it, the
 * publisher assigns the existing "Task" type and prefixes the title with
 * "Test - " (the "test" label is set in both cases).
 */
export function buildTestIssueOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const cases = allTestcaseRefs(runDir);
  if (cases.length === 0) return [];

  const ops: PublishOp[] = [
    { op: 'repo.ensure', repo: ctx.repo },
    { op: 'project.ensure', title: ctx.board },
  ];
  // Evidence for cases that already failed in this run: when `tests issues` is
  // re-run after a harness pass, the testcase issue carries the screenshot link.
  const failureShots = new Map(
    parseFailedTests(runDir).map((failure) => [failure.key, failure.screenshot])
  );
  for (const testcase of cases) {
    const shot = failureShots.get(testcase.key);
    const evidence = shot ? `\n\n${screenshotEvidence(ctx, shot)}` : '';
    ops.push({
      op: 'issue.ensure',
      repo: ctx.repo,
      title: testcase.title,
      body: `${testcase.body}${evidence}\n\n---\nQuelle: ${testcase.source} · Run: ${ctx.runId} · Testcase: ${testcase.key}\n`,
      labels: ['test'],
      labelColors: { test: '0e8a16' },
      addToProject: ctx.board,
      issueType: 'Test',
      updateBody: true,
      issueTypeFallback: 'Task',
      titleFallbackPrefix: TEST_ISSUE_TITLE_PREFIX,
      altTitles: [`${TEST_ISSUE_TITLE_PREFIX}${testcase.title}`],
    });
  }
  return ops;
}

export interface TestStatusUpdate {
  /** Testcase key: `12` (testcases.txt) or `review:<id>` (review_cases.txt). */
  key: string;
  /** Board Status option name, e.g. `In Progress`, `Done`, `Todo`. */
  status: string;
}

function resolveTestcase(cases: TestCaseRef[], key: string): TestCaseRef {
  const wanted = key.trim().replace(/^#/, '');
  const found =
    cases.find((c) => c.key === wanted) ||
    cases.find((c) => c.key === `review:${wanted}`);
  if (!found) {
    throw new Error(`testcase "${key}" not found in testcases.txt / review_cases.txt`);
  }
  return found;
}

/**
 * Set the board Status of MANY test issues in ONE queue/process (the publisher
 * resolves project, field and items once, so a batch of ~100 is cheap).
 * Unknown keys are skipped with a warning so one typo cannot drop the batch.
 */
export function buildTestStatusBatchOps(runDir: string, updates: TestStatusUpdate[]): PublishOp[] {
  const ctx = deriveRun(runDir);
  const cases = allTestcaseRefs(runDir);
  const ops: PublishOp[] = [];
  for (const update of updates) {
    const wanted = update.key.trim().replace(/^#/, '');
    const found =
      cases.find((c) => c.key === wanted) ||
      cases.find((c) => c.key === `review:${wanted}`);
    if (!found) {
      console.warn(`[ghx] testcase "${update.key}" not found in testcases.txt / review_cases.txt — skipped`);
      continue;
    }
    ops.push({
      op: 'issue.status',
      project: ctx.board,
      title: found.title,
      status: update.status,
      altTitles: [`${TEST_ISSUE_TITLE_PREFIX}${found.title}`],
    });
  }
  return ops;
}

/**
 * Set the board Status of EVERY test issue of the run (e.g. all planned cases
 * `In Progress` while a harness/probe pass is executing them).
 */
export function buildTestStatusAllOps(runDir: string, status: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  return allTestcaseRefs(runDir).map((testcase) => ({
    op: 'issue.status' as const,
    project: ctx.board,
    title: testcase.title,
    status,
    altTitles: [`${TEST_ISSUE_TITLE_PREFIX}${testcase.title}`],
  }));
}

/**
 * Set the board Status of ONE test issue, addressed by its stable testcase key
 * (`12` for testcases.txt, `review:<id>` for review_cases.txt).
 */
export function buildTestStatusOps(runDir: string, key: string, status: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const found = resolveTestcase(allTestcaseRefs(runDir), key);
  return [
    {
      op: 'issue.status',
      project: ctx.board,
      title: found.title,
      status,
      altTitles: [`${TEST_ISSUE_TITLE_PREFIX}${found.title}`],
    },
  ];
}

// ---------------------------------------------------------------------------
// Failed tests (one Bug issue per FAIL line of the latest test report)
// ---------------------------------------------------------------------------

export interface FailedTest {
  /** Stable testcase number from `testcases.txt`. */
  key: string;
  /** Exact GitHub issue title: `Bug: Test <n>: <steps>`. */
  issueTitle: string;
  steps: string;
  expected: string;
  observed: string;
  reportFile: string;
  /** Failure screenshot captured by the harness, if present (evidence). */
  screenshot: string | null;
  /** Raw report line (evidence). */
  line: string;
}

function latestReportFile(runDir: string): string | null {
  const files = fs
    .readdirSync(runDir)
    .filter((file) => file.startsWith('test_report_') && file.endsWith('.txt'))
    .sort();
  return files.length > 0 ? files[files.length - 1] : null;
}

/**
 * The harness captures `screenshot_<HHmmss>_<n>.png` next to the report
 * (`test_report_<HHmmss>.txt`), so the failing case's screenshot resolves
 * deterministically from the report file + stable testcase number.
 */
function screenshotFor(runDir: string, reportFile: string, key: string): string | null {
  const suffix = reportFile.replace(/^test_report_/, '').replace(/\.txt$/, '');
  for (const ext of ['.png', '.jpg', '.jpeg']) {
    const name = `screenshot_${suffix}_${key}${ext}`;
    if (fs.existsSync(path.join(runDir, name))) return name;
  }
  return null;
}

/** Absolute blob URL — resolves for every viewer with repo access. */
function repoBlobUrl(ctx: RunContext, file: string): string {
  const normalized = file.split(path.sep).join('/');
  return `https://github.com/${ctx.owner}/${ctx.repo}/blob/main/${normalized}`;
}

/** Evidence line for an issue body: a clickable link to the committed screenshot. */
function screenshotEvidence(ctx: RunContext, file: string): string {
  return `Screenshot: [${file}](${repoBlobUrl(ctx, file)})`;
}

function extractExpected(planLine: string): string {
  const segments = planLine
    .split('|')
    .map((part) => part.trim())
    .filter((part) => /^EXPECT:/i.test(part))
    .map((part) => part.replace(/^EXPECT:\s*/i, '').trim());
  return segments.join(' | ');
}

/**
 * Parse FAIL lines from the latest `test_report_*.txt`:
 * `<n>. <steps> — FAIL — <observed result>`.
 * One entry per failed testcase, deduplicated by stable testcase number.
 */
export function parseFailedTests(runDir: string): FailedTest[] {
  const reportFile = latestReportFile(runDir);
  if (!reportFile) return [];

  const plan = new Map(parseTestcaseRefs(runDir).map((testcase) => [testcase.key, testcase]));
  const seen = new Set<string>();
  const failures: FailedTest[] = [];

  const lines = fs.readFileSync(path.join(runDir, reportFile), 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const match = raw.match(/^\s*(\d+)\.\s+(.+?)\s+[—–-]\s+FAIL(?:ED)?\b\s*(?:[—–-]\s*)?(.*)$/i);
    if (!match) continue;
    const key = match[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const steps = match[2].trim();
    const observed = match[3].trim();
    const planCase = plan.get(key);
    failures.push({
      key,
      issueTitle: truncateTitle(`Bug: Test ${key}: ${steps}`),
      steps,
      expected: planCase ? extractExpected(planCase.body) : '',
      observed,
      reportFile,
      screenshot: screenshotFor(runDir, reportFile, key),
      line: raw.trim(),
    });
  }
  return failures;
}

function testFailureOp(ctx: RunContext, failure: FailedTest): PublishOp {
  const bodyLines = [
    `Failed test in ${failure.reportFile}:`,
    '',
    failure.steps,
  ];
  if (failure.expected) bodyLines.push(`EXPECT: ${failure.expected}`);
  if (failure.observed) bodyLines.push(`Observed: ${failure.observed}`);
  if (failure.screenshot) bodyLines.push(screenshotEvidence(ctx, failure.screenshot));
  bodyLines.push(
    '',
    '---',
    `Quelle: puppeteer_agent · Run: ${ctx.runId} · Testcase: ${failure.key}`
  );
  return {
    op: 'issue.ensure',
    repo: ctx.repo,
    title: failure.issueTitle,
    body: `${bodyLines.join('\n')}\n`,
    labels: ['bug'],
    labelColors: { bug: 'd73a4a' },
    addToProject: ctx.board,
    issueType: 'Bug',
    updateBody: true,
  };
}

/**
 * One real issue of type "Bug" per FAILED testcase (idempotent by title
 * `Bug: Test <n>: <steps>`). Created at checkpoint C, before bugfixing.
 */
export function buildTestFailureOps(runDir: string): PublishOp[] {
  const ctx = deriveRun(runDir);
  const failures = parseFailedTests(runDir);
  if (failures.length === 0) return [];
  return [
    { op: 'repo.ensure', repo: ctx.repo },
    { op: 'project.ensure', title: ctx.board },
    ...failures.map((failure) => testFailureOp(ctx, failure)),
  ];
}

/** JSON payload written to `test_failures.json` (consumed by bugfix_agent). */
export function testFailuresReport(runDir: string): {
  runId: string;
  report: string | null;
  failures: FailedTest[];
} {
  const ctx = deriveRun(runDir);
  return { runId: ctx.runId, report: latestReportFile(runDir), failures: parseFailedTests(runDir) };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

export function renderReport(title: string, ctx: RunContext, summary: PublishSummary): string {
  const counts = Object.entries(summary.counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `  ${key}: ${value}`);

  return [
    `${title} - Run: ${ctx.runId}`,
    `Theme:   ${ctx.theme || '(none)'}`,
    `Repo:    https://github.com/${ctx.owner}/${ctx.repo}`,
    `Project: ${ctx.board}`,
    '',
    `Result:  ok=${summary.ops.ok} failed=${summary.ops.failed} (${summary.durationMs} ms)`,
    'Counts:',
    ...(counts.length ? counts : ['  (none)']),
    '',
    'Errors:',
    ...(summary.errors.length
      ? summary.errors.slice(0, 20).map((e) => `  [${e.index}] ${e.label}: ${e.message}`)
      : ['  (none)']),
    '',
  ].join('\n');
}

export function formatSummaryLine(summary: PublishSummary, summaryPath?: string): string {
  const suffix = summaryPath ? ` -> ${summaryPath}` : '';
  return (
    `[ghx] ${summary.label} · run ${summary.runId || '?'} · ` +
    `ops=${summary.ops.total} ok=${summary.ops.ok} failed=${summary.ops.failed}` +
    `${suffix}`
  );
}
