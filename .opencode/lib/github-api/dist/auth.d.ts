import type { GitHubAuth } from './types.js';
/**
 * Verify GitHub authentication and return user info with scopes
 */
export declare function verifyAuth(): Promise<GitHubAuth>;
/**
 * Check if token has required scopes
 */
export declare function checkRequiredScopes(requiredScopes: string[]): Promise<{
    hasAll: boolean;
    missing: string[];
}>;
/**
 * Verify MCP-like preflight checks (replaces github_setup_agent MCP probes)
 */
export declare function verifyPreflight(): Promise<{
    pat: {
        present: boolean;
        length?: number;
    };
    owner: {
        present: boolean;
        value?: string;
    };
    github: {
        reachable: boolean;
        login?: string;
        error?: string;
    };
    projects: {
        reachable: boolean;
        account?: string;
        projectScope: boolean;
        error?: string;
    };
    consistency: {
        match: boolean;
        warning?: string;
    };
    tools: {
        node: {
            found: boolean;
            version?: string;
            error?: string;
        };
        sqlite3: {
            found: boolean;
            version?: string;
            error?: string;
        };
    };
}>;
//# sourceMappingURL=auth.d.ts.map