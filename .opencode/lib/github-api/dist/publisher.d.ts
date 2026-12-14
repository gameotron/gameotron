export interface RepoEnsureOp {
    op: 'repo.ensure';
    repo: string;
    private?: boolean;
    autoInit?: boolean;
}
export interface FileCommitOp {
    op: 'file.commit';
    repo: string;
    path: string;
    /** Absolute path or path relative to the queue file. */
    source?: string;
    /** Inline content; used only when `source` is absent. */
    content?: string;
    message: string;
    optional?: boolean;
}
export interface ReadmeSyncOp {
    op: 'readme.sync';
    repo: string;
    source: string;
    message?: string;
    markers?: {
        start?: string;
        end?: string;
    };
}
export interface ProjectEnsureOp {
    op: 'project.ensure';
    title: string;
}
export interface FieldEnsureOp {
    op: 'project.field.ensure';
    project: string;
    name: string;
    dataType: 'NUMBER' | 'TEXT' | 'DATE' | 'SINGLE_SELECT';
    options?: string[];
}
export interface IssueEnsureOp {
    op: 'issue.ensure';
    repo: string;
    title: string;
    body: string;
    labels?: string[];
    labelColors?: Record<string, string>;
    labelDescriptions?: Record<string, string>;
    /** Board title; adds the issue to this project when set. */
    addToProject?: string;
    /** Issue type name (owner/org level), e.g. "Test"; assigned idempotently. */
    issueType?: string;
    /** Fallback issue type when `issueType` cannot be assigned, e.g. "Task". */
    issueTypeFallback?: string;
    /** Prefix prepended to the title when the fallback type is used, e.g. "Test - ". */
    titleFallbackPrefix?: string;
    /** Additional titles accepted when looking up an existing issue (e.g. the prefixed variant). */
    altTitles?: string[];
    /**
     * Rewrite the body of a reused issue when it differs from `body`.
     * Off by default (a reused issue keeps its body); use it for generated,
     * evidence-bearing issues where a later run adds links (e.g. screenshots).
     */
    updateBody?: boolean;
}
export interface StatusOp {
    op: 'issue.status';
    project: string;
    title: string;
    status: string;
    field?: string;
    /** Additional item titles accepted when resolving the item (e.g. the prefixed variant). */
    altTitles?: string[];
}
export interface DraftEnsureOp {
    op: 'draft.ensure';
    project: string;
    title: string;
    /** Reuse an existing item whose title starts with this prefix. */
    titlePrefix?: string;
    body: string;
}
export interface DraftConvertOp {
    op: 'draft.convert';
    project: string;
    repo: string;
    title?: string;
    titlePrefix?: string;
}
export interface ArchiveOp {
    op: 'item.archive';
    project: string;
    titlePrefix: string;
    keep?: string[];
    keepPrefixes?: string[];
}
export interface FieldSetOp {
    op: 'item.field.set';
    project: string;
    title?: string;
    titlePrefix?: string;
    field: string;
    value: string | number;
    valueType: 'number' | 'text' | 'single_select' | 'date';
}
export type PublishOp = RepoEnsureOp | FileCommitOp | ReadmeSyncOp | ProjectEnsureOp | FieldEnsureOp | IssueEnsureOp | StatusOp | DraftEnsureOp | DraftConvertOp | ArchiveOp | FieldSetOp;
export interface OpError {
    index: number;
    op: PublishOp['op'];
    label: string;
    message: string;
}
export interface PublishSummary {
    label: string;
    runId?: string;
    repo?: string;
    project?: string;
    mode: 'apply' | 'dry-run';
    startedAt: string;
    durationMs: number;
    ops: {
        total: number;
        ok: number;
        failed: number;
    };
    counts: Record<string, number>;
    errors: OpError[];
    files: string[];
}
export interface RunOptions {
    /** Base directory for relative `source` paths (usually the queue file dir). */
    baseDir?: string;
    label?: string;
    runId?: string;
    repo?: string;
    project?: string;
    strict?: boolean;
    dryRun?: boolean;
}
/**
 * Execute a queue of publish operations.
 * Never throws for per-op failures unless `strict` is set.
 */
export declare function runOps(ops: PublishOp[], options?: RunOptions): Promise<PublishSummary>;
//# sourceMappingURL=publisher.d.ts.map