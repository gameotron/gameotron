import { Octokit } from '@octokit/rest';
/**
 * Create authenticated Octokit REST client
 */
export declare function createRestClient(): Octokit;
/**
 * Create authenticated GraphQL client
 */
export declare function createGraphQLClient(): import("@octokit/graphql/dist-types/types.js").graphql;
/**
 * Get the GitHub owner from environment
 */
export declare function getGitHubOwner(): string;
/**
 * Format error for logging
 */
export declare function formatError(error: unknown): string;
/**
 * Retry wrapper for transient failures
 */
export declare function withRetry<T>(fn: () => Promise<T>, maxRetries?: number, baseDelay?: number): Promise<T>;
//# sourceMappingURL=client.d.ts.map