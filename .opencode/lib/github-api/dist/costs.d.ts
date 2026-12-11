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
/**
 * Tool-input markers for direct GitHub API usage. Kept as a list so the SQL
 * and the docs stay in sync.
 */
export declare const GITHUB_TOOL_MARKERS: string[];
export declare function emptyTotals(): TokenTotals;
export declare function runIdToEpoch(runId: string): number | null;
export declare function parseSince(value: number | string | undefined): number | undefined;
/** Write the run-start baseline once (called by `ghx preflight`). */
export declare function writeCostsBaseline(runDir: string, sessionId?: string | null): {
    created: boolean;
    file: string;
};
export declare function formatPercent(value: number | null): string;
export declare function renderCostsReport(summary: CostSummary): string;
export declare function formatCostsLine(summary: CostSummary): string;
export declare function formatGithubShareLine(summary: CostSummary): string;
/**
 * Build and write `<runDir>/costs.txt`. Never throws for an empty run: an
 * empty report with zero values is still written.
 */
export declare function writeCostsReport(options: CostsOptions): CostSummary;
//# sourceMappingURL=costs.d.ts.map