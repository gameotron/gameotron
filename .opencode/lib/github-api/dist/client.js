"use strict";
// Octokit client factory
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRestClient = createRestClient;
exports.createGraphQLClient = createGraphQLClient;
exports.getGitHubOwner = getGitHubOwner;
exports.formatError = formatError;
exports.withRetry = withRetry;
const rest_1 = require("@octokit/rest");
const graphql_1 = require("@octokit/graphql");
/**
 * Create authenticated Octokit REST client
 */
function createRestClient() {
    const token = process.env.GITHUB_PAT;
    if (!token) {
        throw new Error('GITHUB_PAT environment variable is not set');
    }
    return new rest_1.Octokit({
        // NOTE: @octokit/core v5 hands authStrategy an options OBJECT, while
        // @octokit/auth-token v4 requires a plain string -> use core's built-in auth.
        auth: token,
        throttle: {
            onRateLimit: (retryAfter, options, octokit) => {
                console.warn(`[GitHub API] Rate limited. Retrying after ${retryAfter} seconds...`);
                return octokit.request(options);
            },
            onSecondaryRateLimit: (retryAfter, options, octokit) => {
                console.warn(`[GitHub API] Secondary rate limit. Retrying after ${retryAfter} seconds...`);
                return octokit.request(options);
            },
        },
    });
}
/**
 * Create authenticated GraphQL client
 */
function createGraphQLClient() {
    const token = process.env.GITHUB_PAT;
    if (!token) {
        throw new Error('GITHUB_PAT environment variable is not set');
    }
    return graphql_1.graphql.defaults({
        headers: {
            authorization: `Bearer ${token}`,
        },
    });
}
/**
 * Get the GitHub owner from environment
 */
function getGitHubOwner() {
    const owner = process.env.GITHUB_OWNER;
    if (!owner) {
        throw new Error('GITHUB_OWNER environment variable is not set');
    }
    return owner;
}
/**
 * Format error for logging
 */
function formatError(error) {
    if (error instanceof Error) {
        const ghError = error;
        if (ghError.status) {
            return `GitHub API Error (${ghError.status}): ${ghError.message}`;
        }
        return error.message;
    }
    return String(error);
}
/**
 * Retry wrapper for transient failures
 */
async function withRetry(fn, maxRetries = 3, baseDelay = 1000) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        }
        catch (error) {
            lastError = error;
            const err = error;
            // Don't retry auth errors or 4xx errors (except 429)
            if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
                throw error;
            }
            // GraphQL reports permission/schema problems as 200 responses with an
            // `errors` array and no HTTP status. Those never become retryable.
            const gqlErrors = error?.errors;
            const nonRetryable = new Set([
                'INSUFFICIENT_SCOPES',
                'FORBIDDEN',
                'NOT_FOUND',
                'UNPROCESSABLE',
                'BAD_USER_INPUT',
            ]);
            if (Array.isArray(gqlErrors) && gqlErrors.some((e) => e?.type && nonRetryable.has(e.type))) {
                throw error;
            }
            if (attempt < maxRetries) {
                const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000;
                console.warn(`[GitHub API] Attempt ${attempt + 1} failed, retrying in ${Math.round(delay)}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    }
    throw lastError;
}
//# sourceMappingURL=client.js.map