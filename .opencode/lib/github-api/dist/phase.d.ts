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
export declare function buildCommitOps(runDir: string, files: string[]): PublishOp[];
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
export declare function renderReport(title: string, ctx: RunContext, summary: PublishSummary): string;
export declare function formatSummaryLine(summary: PublishSummary, summaryPath?: string): string;
export {};
//# sourceMappingURL=phase.d.ts.map