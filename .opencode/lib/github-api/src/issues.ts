// Issue operations using Octokit REST API

import { createRestClient, getGitHubOwner, withRetry, formatError } from './client.js';
import type { Issue, Label, CreateIssueOptions, EnsureLabelOptions, GitHubError } from './types.js';

const octokit = createRestClient();
const owner = getGitHubOwner();

/**
 * List issues in a repository
 */
export async function listIssues(repo: string, state: 'open' | 'closed' | 'all' = 'all'): Promise<Issue[]> {
  return withRetry(async () => {
    const { data } = await octokit.rest.issues.listForRepo({
      owner,
      repo,
      state,
      per_page: 100,
    });
    return data as Issue[];
  });
}

/**
 * Get issue by exact title match (for idempotency)
 */
export async function getIssueByTitle(repo: string, title: string): Promise<Issue | null> {
  const issues = await listIssues(repo, 'all');
  return issues.find(issue => issue.title === title) || null;
}

/**
 * Create a new issue
 */
export async function createIssue(options: CreateIssueOptions): Promise<Issue> {
  return withRetry(async () => {
    const { owner: repoOwner, repo, title, body, labels = [] } = options;

    const { data } = await octokit.rest.issues.create({
      owner: repoOwner,
      repo,
      title,
      body,
      labels,
    });
    return data as Issue;
  });
}

/**
 * Create or get existing issue by title (idempotent)
 */
export async function createOrGetIssue(options: CreateIssueOptions): Promise<{ issue: Issue; created: boolean }> {
  const existing = await getIssueByTitle(options.repo, options.title);
  if (existing) {
    console.log(`[GitHub API] Issue "${options.title}" already exists (#${existing.number})`);
    return { issue: existing, created: false };
  }
  console.log(`[GitHub API] Creating issue "${options.title}"...`);
  const issue = await createIssue(options);
  return { issue, created: true };
}

/**
 * Close an issue
 */
export async function closeIssue(repo: string, issueNumber: number): Promise<Issue> {
  return withRetry(async () => {
    const { data } = await octokit.rest.issues.update({
      owner,
      repo,
      issue_number: issueNumber,
      state: 'closed',
    });
    return data as Issue;
  });
}

/**
 * Edit an issue
 */
export async function editIssue(repo: string, issueNumber: number, updates: Partial<Issue>): Promise<Issue> {
  return withRetry(async () => {
    const { data } = await octokit.rest.issues.update({
      owner,
      repo,
      issue_number: issueNumber,
      title: updates.title,
      body: updates.body,
      state: updates.state as 'open' | 'closed' | undefined,
    });
    return data as Issue;
  });
}

/**
 * Ensure a label exists (create if not found)
 */
export async function ensureLabel(options: EnsureLabelOptions): Promise<Label> {
  return withRetry(async () => {
    const { owner: repoOwner, repo, name, color, description } = options;

    try {
      const { data } = await octokit.rest.issues.getLabel({
        owner: repoOwner,
        repo,
        name,
      });
      return data as Label;
    } catch (error) {
      const err = error as GitHubError;
      if (err.status === 404) {
        console.log(`[GitHub API] Creating label "${name}"...`);
        const { data } = await octokit.rest.issues.createLabel({
          owner: repoOwner,
          repo,
          name,
          color,
          description,
        });
        return data as Label;
      }
      throw error;
    }
  });
}

/**
 * Add labels to an issue
 */
export async function addLabelsToIssue(repo: string, issueNumber: number, labels: string[]): Promise<void> {
  return withRetry(async () => {
    await octokit.rest.issues.addLabels({
      owner,
      repo,
      issue_number: issueNumber,
      labels,
    });
  });
}

/**
 * Remove label from an issue
 */
export async function removeLabelFromIssue(repo: string, issueNumber: number, label: string): Promise<void> {
  return withRetry(async () => {
    await octokit.rest.issues.removeLabel({
      owner,
      repo,
      issue_number: issueNumber,
      name: label,
    });
  });
}

/**
 * Get issue comments
 */
export async function getIssueComments(repo: string, issueNumber: number): Promise<any[]> {
  return withRetry(async () => {
    const { data } = await octokit.rest.issues.listComments({
      owner,
      repo,
      issue_number: issueNumber,
    });
    return data;
  });
}

/**
 * Create issue comment
 */
export async function createIssueComment(repo: string, issueNumber: number, body: string): Promise<any> {
  return withRetry(async () => {
    const { data } = await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: issueNumber,
      body,
    });
    return data;
  });
}