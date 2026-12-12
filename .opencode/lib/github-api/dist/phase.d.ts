import type { PublishOp, PublishSummary } from './publisher.js';
export declare const README_START = "<!-- GAMEOTRON:DESCRIPTION:START -->";
export declare const README_END = "<!-- GAMEOTRON:DESCRIPTION:END -->";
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
export declare function deriveRun(runDir: string): RunContext;
export declare function parseConcepts(text: string): Concept[];
export declare function parseExpertScores(text: string): Record<number, ExpertScore>;
export declare function parseScoringTable(text: string): Record<number, ScoringRow>;
export declare function parseWinner(text: string): number | null;
export declare function parseBuglist(text: string): ParsedBug[];
export declare function mergeReadmeContent(current: string | null, description: string, startMarker?: string, endMarker?: string): string;
export declare function buildConceptsOps(runDir: string): PublishOp[];
export type Checkpoint = 'A' | 'B' | 'C' | 'D' | 'E';
export declare function buildCheckpointOps(runDir: string, checkpoint: Checkpoint): PublishOp[];
interface JuiceGap {
    title: string;
    body?: string;
}
export declare function parseJuiceGaps(text: string): JuiceGap[];
export declare function buildJuicePlanOps(runDir: string): PublishOp[];
export declare const DEPLOY_ACTIONS: Array<[string, string]>;
export declare function buildDeployIssueOps(runDir: string): PublishOp[];
export declare function buildDeployPushOps(runDir: string): PublishOp[];
export declare function buildCommitOps(runDir: string, files: string[], message?: string): PublishOp[];
export interface StatusUpdate {
    title: string;
    status: string;
}
export declare function buildBoardStatusOps(runDir: string, updates: StatusUpdate[]): PublishOp[];
/**
 * Start a tracked piece of work: ensure the draft issue exists (e.g. the
 * "Audio Direction:" / "Visual Direction:" drafts, which are otherwise only
 * created at checkpoint A) and set its Status to "In Progress" in ONE queue.
 * The same exact title must be used with `buildBoardStatusOps(..., 'Done')`
 * when the work finishes.
 */
export declare function buildBoardBeginOps(runDir: string, title: string, body?: string): PublishOp[];
export interface TestCaseRef {
    /** Stable reference: numeric testcase ID or `review:<case-id>`. */
    key: string;
    title: string;
    body: string;
    source: 'puppeteer_agent' | 'review_agent';
}
/**
 * Parse `testcases.txt` (one numbered test case per line).
 */
export declare function parseTestcaseRefs(runDir: string): TestCaseRef[];
/**
 * Parse `review_cases.txt` (`<ID> | <what to verify> | EXPECT: ...`).
 */
export declare function parseReviewCaseRefs(runDir: string): TestCaseRef[];
export declare function allTestcaseRefs(runDir: string): TestCaseRef[];
/** Title prefix used when the native "Test" issue type is unavailable. */
export declare const TEST_ISSUE_TITLE_PREFIX = "Test - ";
/**
 * Create one real issue per testcase (idempotent by title) and add it to the
 * run board. Call this right after testcases.txt/review_cases.txt are
 * generated, BEFORE the tests execute.
 *
 * Preferred: native issue type "Test". When the PAT cannot create it, the
 * publisher assigns the existing "Task" type and prefixes the title with
 * "Test - " (the "test" label is set in both cases).
 */
export declare function buildTestIssueOps(runDir: string): PublishOp[];
export interface TestStatusUpdate {
    /** Testcase key: `12` (testcases.txt) or `review:<id>` (review_cases.txt). */
    key: string;
    /** Board Status option name, e.g. `In Progress`, `Done`, `Todo`. */
    status: string;
}
/**
 * Set the board Status of MANY test issues in ONE queue/process (the publisher
 * resolves project, field and items once, so a batch of ~100 is cheap).
 * Unknown keys are skipped with a warning so one typo cannot drop the batch.
 */
export declare function buildTestStatusBatchOps(runDir: string, updates: TestStatusUpdate[]): PublishOp[];
/**
 * Set the board Status of EVERY test issue of the run (e.g. all planned cases
 * `In Progress` while a harness/probe pass is executing them).
 */
export declare function buildTestStatusAllOps(runDir: string, status: string): PublishOp[];
/**
 * Set the board Status of ONE test issue, addressed by its stable testcase key
 * (`12` for testcases.txt, `review:<id>` for review_cases.txt).
 */
export declare function buildTestStatusOps(runDir: string, key: string, status: string): PublishOp[];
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
/**
 * Parse FAIL lines from the latest `test_report_*.txt`:
 * `<n>. <steps> — FAIL — <observed result>`.
 * One entry per failed testcase, deduplicated by stable testcase number.
 */
export declare function parseFailedTests(runDir: string): FailedTest[];
/**
 * One real issue of type "Bug" per FAILED testcase (idempotent by title
 * `Bug: Test <n>: <steps>`). Created at checkpoint C, before bugfixing.
 */
export declare function buildTestFailureOps(runDir: string): PublishOp[];
/** JSON payload written to `test_failures.json` (consumed by bugfix_agent). */
export declare function testFailuresReport(runDir: string): {
    runId: string;
    report: string | null;
    failures: FailedTest[];
};
export declare function renderReport(title: string, ctx: RunContext, summary: PublishSummary): string;
export declare function formatSummaryLine(summary: PublishSummary, summaryPath?: string): string;
export {};
//# sourceMappingURL=phase.d.ts.map