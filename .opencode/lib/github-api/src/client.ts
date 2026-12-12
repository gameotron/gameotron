// Octokit client factory

import { Octokit } from '@octokit/rest';
import { graphql } from '@octokit/graphql';
import type { GitHubAuth, GitHubError } from './types.js';

/**
 * Create authenticated Octokit REST client
 */
export function createRestClient(): Octokit {
  const token = process.env.GITHUB_PAT;
  if (!token) {
    throw new Error('GITHUB_PAT environment variable is not set');
  }

  return new Octokit({
    // NOTE: @octokit/core v5 hands authStrategy an options OBJECT, while
    // @octokit/auth-token v4 requires a plain string -> use core's built-in auth.
    auth: token,
    throttle: {
      onRateLimit: (retryAfter: number, options: any, octokit: Octokit) => {
        console.warn(`[GitHub API] Rate limited. Retrying after ${retryAfter} seconds...`);
        return octokit.request(options);
      },
      onSecondaryRateLimit: (retryAfter: number, options: any, octokit: Octokit) => {
        console.warn(`[GitHub API] Secondary rate limit. Retrying after ${retryAfter} seconds...`);
        return octokit.request(options);
      },
    },
  });
}

/**
 * Create authenticated GraphQL client
 */
export function createGraphQLClient() {
  const token = process.env.GITHUB_PAT;
  if (!token) {
    throw new Error('GITHUB_PAT environment variable is not set');
  }

  return graphql.defaults({
    headers: {
      authorization: `Bearer ${token}`,
    },
  });
}

/**
 * Get the GitHub owner from environment
 */
export function getGitHubOwner(): string {
  const owner = process.env.GITHUB_OWNER;
  if (!owner) {
    throw new Error('GITHUB_OWNER environment variable is not set');
  }
  return owner;
}

/**
 * Format error for logging
 */
export function formatError(error: unknown): string {
  if (error instanceof Error) {
    const ghError = error as GitHubError;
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
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelay = 1000
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const err = error as GitHubError;

      // Don't retry auth errors or 4xx errors (except 429)
      if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
        throw error;
      }

      // GraphQL reports permission/schema problems as 200 responses with an
      // `errors` array and no HTTP status. Those never become retryable.
      const gqlErrors = (error as { errors?: { type?: string }[] })?.errors;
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