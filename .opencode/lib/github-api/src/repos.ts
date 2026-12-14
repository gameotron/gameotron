// Repository operations using Octokit REST API

import { createRestClient, getGitHubOwner, withRetry, formatError } from './client.js';
import type { Repository, FileContent, CreateFileOptions, SearchRepositoriesResult, GitHubError } from './types.js';

const octokit = createRestClient();
const owner = getGitHubOwner();

/**
 * Search for repositories by name
 */
export async function searchRepositories(query: string): Promise<SearchRepositoriesResult> {
  return withRetry(async () => {
    const { data } = await octokit.rest.search.repos({
      q: `${query} user:${owner}`,
      per_page: 10,
    });
    return {
      items: data.items as Repository[],
      total_count: data.total_count,
    };
  });
}

/**
 * Check if a repository exists
 */
export async function repositoryExists(repoName: string): Promise<Repository | null> {
  // Authoritative existence check first: the search API indexes lazily, so a
  // freshly created private repo is invisible there for a while and a re-run
  // would then try to create it a second time (422 "name already exists").
  try {
    const { data } = await octokit.rest.repos.get({ owner, repo: repoName });
    return data as Repository;
  } catch {
    // 404 (or any lookup failure) -> fall through to the search index below
  }
  try {
    const result = await searchRepositories(`repo:${repoName}`);
    return result.items.find(r => r.name === repoName) || null;
  } catch {
    return null;
  }
}

/**
 * Create a new repository
 */
export async function createRepository(name: string, options: { private?: boolean; autoInit?: boolean } = {}): Promise<Repository> {
  return withRetry(async () => {
    const { data } = await octokit.rest.repos.createForAuthenticatedUser({
      name,
      private: options.private ?? true,
      auto_init: options.autoInit ?? true,
    });
    return data as Repository;
  });
}

/**
 * Ensure repository exists (create if not found)
 */
export async function ensureRepository(name: string, options: { private?: boolean; autoInit?: boolean } = {}): Promise<Repository> {
  const existing = await repositoryExists(name);
  if (existing) {
    console.log(`[GitHub API] Repository ${owner}/${name} already exists`);
    return existing;
  }
  console.log(`[GitHub API] Creating repository ${owner}/${name}...`);
  try {
    return await createRepository(name, options);
  } catch (error) {
    // "name already exists" = created in a previous attempt / race -> reuse
    if (/already exists/i.test(String((error as Error)?.message || error))) {
      const again = await repositoryExists(name);
      if (again) return again;
    }
    throw error;
  }
}

/**
 * Get file contents from repository
 */
export async function getFileContents(repo: string, path: string, ref = 'main'): Promise<FileContent | null> {
  try {
    const { data } = await withRetry(async () => {
      return await octokit.rest.repos.getContent({
        owner,
        repo,
        path,
        ref,
      });
    });

    const fileData = data as any;
    if (fileData.type !== 'file') {
      return null;
    }

    // Decode base64 content
    const base64 = (fileData.content || '').replace(/\s+/g, '');
    const content = Buffer.from(base64, 'base64').toString('utf-8');

    return {
      content,
      base64,
      sha: fileData.sha,
      size: fileData.size,
      encoding: fileData.encoding,
    };
  } catch (error) {
    const err = error as GitHubError;
    if (err.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Create or update a file in repository
 */
export async function createOrUpdateFile(options: CreateFileOptions): Promise<{ sha: string; html_url: string }> {
  const { owner: repoOwner, repo, path, content, message, branch = 'main', sha } = options;

  return withRetry(async () => {
    const params: any = {
      owner: repoOwner,
      repo,
      path,
      message,
      // Bytes are committed byte-exact; only strings go through UTF-8.
      content: Buffer.isBuffer(content)
        ? content.toString('base64')
        : Buffer.from(content, 'utf-8').toString('base64'),
      branch,
    };

    if (sha) {
      params.sha = sha;
    }

    const { data } = await octokit.rest.repos.createOrUpdateFileContents(params);
    if (!data.content || !data.content.sha) {
      throw new Error('File content or SHA is null after create/update');
    }
    return {
      sha: data.content.sha,
      html_url: data.content.html_url || '',
    };
  });
}

/**
 * Commit a file (idempotent: creates if not exists, updates if changed)
 */
export async function commitFile(
  repo: string,
  path: string,
  content: string | Buffer,
  message: string
): Promise<{ created: boolean; sha: string; html_url: string }> {
  const existing = await getFileContents(repo, path);

  if (existing) {
    // Binaries compare byte-exact via base64; text compares as text.
    const unchanged = Buffer.isBuffer(content)
      ? existing.base64 === content.toString('base64')
      : existing.content === content;
    if (unchanged) {
      console.log(`[GitHub API] File ${path} unchanged, skipping`);
      return { created: false, sha: existing.sha, html_url: '' };
    }
    console.log(`[GitHub API] Updating file ${path}...`);
    const result = await createOrUpdateFile({
      owner,
      repo,
      path,
      content,
      message,
      sha: existing.sha,
    });
    return { created: false, sha: result.sha, html_url: result.html_url };
  } else {
    console.log(`[GitHub API] Creating file ${path}...`);
    const result = await createOrUpdateFile({
      owner,
      repo,
      path,
      content,
      message,
    });
    return { created: true, sha: result.sha, html_url: result.html_url };
  }
}