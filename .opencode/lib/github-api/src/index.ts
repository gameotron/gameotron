// Main exports for GitHub API client

export * from './types.js';
export * from './client.js';
export * from './repos.js';
export * from './projects.js';
export * from './issues.js';
export * from './auth.js';
export * from './publisher.js';
export * from './phase.js';
export * from './costs.js';

// Convenience function to get all clients at once
import { createRestClient, createGraphQLClient, getGitHubOwner, withRetry, formatError } from './client.js';

export function createClients() {
  return {
    rest: createRestClient(),
    graphql: createGraphQLClient(),
    owner: getGitHubOwner(),
    withRetry,
    formatError,
  };
}