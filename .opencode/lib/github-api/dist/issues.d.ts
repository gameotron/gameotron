import type { Issue, Label, CreateIssueOptions, EnsureLabelOptions } from './types.js';
/**
 * List issues in a repository
 */
export declare function listIssues(repo: string, state?: 'open' | 'closed' | 'all'): Promise<Issue[]>;
/**
 * Get issue by exact title match (for idempotency)
 */
export declare function getIssueByTitle(repo: string, title: string): Promise<Issue | null>;
/**
 * Create a new issue
 */
export declare function createIssue(options: CreateIssueOptions): Promise<Issue>;
/**
 * Create or get existing issue by title (idempotent)
 */
export declare function createOrGetIssue(options: CreateIssueOptions): Promise<{
    issue: Issue;
    created: boolean;
}>;
/**
 * Close an issue
 */
export declare function closeIssue(repo: string, issueNumber: number): Promise<Issue>;
/**
 * Edit an issue
 */
export declare function editIssue(repo: string, issueNumber: number, updates: Partial<Issue>): Promise<Issue>;
/**
 * Ensure a label exists (create if not found)
 */
export declare function ensureLabel(options: EnsureLabelOptions): Promise<Label>;
/**
 * Add labels to an issue
 */
export declare function addLabelsToIssue(repo: string, issueNumber: number, labels: string[]): Promise<void>;
/**
 * Remove label from an issue
 */
export declare function removeLabelFromIssue(repo: string, issueNumber: number, label: string): Promise<void>;
/**
 * Get issue comments
 */
export declare function getIssueComments(repo: string, issueNumber: number): Promise<any[]>;
/**
 * Create issue comment
 */
export declare function createIssueComment(repo: string, issueNumber: number, body: string): Promise<any>;
//# sourceMappingURL=issues.d.ts.map