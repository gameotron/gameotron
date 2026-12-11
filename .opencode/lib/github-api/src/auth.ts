// Authentication verification

import { createRestClient, getGitHubOwner, withRetry, formatError } from './client.js';
import type { GitHubAuth, GitHubError } from './types.js';
import { execFileSync } from 'node:child_process';

const octokit = createRestClient();
const owner = getGitHubOwner();

/** Check if a command exists in PATH */
function checkCommandInPath(command: string): { found: boolean; path?: string; error?: string } {
  try {
    const isWindows = process.platform === 'win32';
    const checkCmd = isWindows ? 'where' : 'which';
    const out = execFileSync(checkCmd, [command], { encoding: 'utf8', shell: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    const firstPath = out.trim().split(/\r?\n/)[0];
    return { found: true, path: firstPath };
  } catch {
    return { found: false, error: `${command} not found in PATH` };
  }
}

/** Verify required tools are available in PATH */
function verifyTools(): { node: { found: boolean; version?: string; error?: string }; sqlite3: { found: boolean; version?: string; error?: string } } {
  const nodeCheck = checkCommandInPath('node');
  const sqlite3Check = checkCommandInPath('sqlite3');
  
  let nodeVersion: string | undefined;
  if (nodeCheck.found) {
    try {
      nodeVersion = execFileSync('node', ['--version'], { encoding: 'utf8', timeout: 3000 }).trim();
    } catch { /* ignore */ }
  }
  
  let sqlite3Version: string | undefined;
  if (sqlite3Check.found) {
    try {
      sqlite3Version = execFileSync('sqlite3', ['--version'], { encoding: 'utf8', timeout: 3000 }).trim();
    } catch { /* ignore */ }
  }
  
  return {
    node: { found: nodeCheck.found, version: nodeVersion, error: nodeCheck.error },
    sqlite3: { found: sqlite3Check.found, version: sqlite3Version, error: sqlite3Check.error },
  };
}

/**
 * Verify GitHub authentication and return user info with scopes
 */
export async function verifyAuth(): Promise<GitHubAuth> {
  return withRetry(async () => {
    const { data, headers } = await octokit.rest.users.getAuthenticated();

    // Authoritative scope list comes straight from the response header.
    // (The probe-based fallback below mis-reports `project` because the
    // classic user-projects endpoint now 404s for user accounts.)
    const header = headers['x-oauth-scopes'];
    const scopes = Array.isArray(header)
      ? header
      : typeof header === 'string' && header.trim()
        ? header.split(',').map((s) => s.trim()).filter(Boolean)
        : await getTokenScopes();

    return {
      login: data.login,
      scopes,
    };
  });
}

/**
 * Get token scopes by checking what operations work
 */
async function getTokenScopes(): Promise<string[]> {
  const scopes: string[] = [];
  
  // Test repo scope
  try {
    await octokit.rest.repos.listForAuthenticatedUser({ per_page: 1 });
    scopes.push('repo');
  } catch {
    // repo scope not available
  }
  
  // Test project scope
  try {
    await octokit.rest.projects.listForUser({ username: owner, per_page: 1 });
    scopes.push('project');
  } catch {
    // project scope not available
  }
  
  // Test workflow scope
  try {
    await octokit.rest.actions.listRepoWorkflows({ owner, repo: 'test', per_page: 1 });
    scopes.push('workflow');
  } catch {
    // workflow scope not available
  }
  
  return scopes;
}

/**
 * Check if token has required scopes
 */
export async function checkRequiredScopes(requiredScopes: string[]): Promise<{ hasAll: boolean; missing: string[] }> {
  const auth = await verifyAuth();
  const missing = requiredScopes.filter(scope => !auth.scopes.includes(scope));
  return {
    hasAll: missing.length === 0,
    missing,
  };
}

/**
 * Verify MCP-like preflight checks (replaces github_setup_agent MCP probes)
 */
export async function verifyPreflight(): Promise<{
  pat: { present: boolean; length?: number };
  owner: { present: boolean; value?: string };
  github: { reachable: boolean; login?: string; error?: string };
  projects: { reachable: boolean; account?: string; projectScope: boolean; error?: string };
  consistency: { match: boolean; warning?: string };
  tools: { node: { found: boolean; version?: string; error?: string }; sqlite3: { found: boolean; version?: string; error?: string } };
}> {
  const result: {
    pat: { present: boolean; length?: number };
    owner: { present: boolean; value?: string };
    github: { reachable: boolean; login?: string; error?: string };
    projects: { reachable: boolean; account?: string; projectScope: boolean; error?: string };
    consistency: { match: boolean; warning?: string };
    tools: { node: { found: boolean; version?: string; error?: string }; sqlite3: { found: boolean; version?: string; error?: string } };
  } = {
    pat: { present: false, length: 0 },
    owner: { present: false, value: '' },
    github: { reachable: false, error: '' },
    projects: { reachable: false, projectScope: false, error: '' },
    consistency: { match: false },
    tools: { node: { found: false }, sqlite3: { found: false } },
  };

  // Check PAT
  const pat = process.env.GITHUB_PAT;
  result.pat.present = !!pat;
  result.pat.length = pat?.length || 0;

  // Check Owner
  const ownerEnv = process.env.GITHUB_OWNER;
  result.owner.present = !!ownerEnv;
  result.owner.value = ownerEnv || '';

  // Check required tools in PATH (always, even if PAT/Owner missing)
  result.tools = verifyTools();

  if (!pat || !ownerEnv) {
    return result;
  }

  // Check GitHub MCP (REST API)
  try {
    const auth = await verifyAuth();
    result.github.reachable = true;
    result.github.login = auth.login;
  } catch (error) {
    result.github.error = formatError(error);
  }

  // Check gh-projects (Projects v2 via GraphQL)
  try {
    const projects = await (await import('./projects.js')).listProjects();
    result.projects.reachable = true;
    result.projects.account = owner;
    
    // Check project scope by trying to create a project (dry-run via list)
    const scopeCheck = await checkRequiredScopes(['project']);
    result.projects.projectScope = scopeCheck.hasAll;
  } catch (error) {
    result.projects.error = formatError(error);
  }

  // Consistency check
  if (result.github.login && result.owner.value) {
    result.consistency.match = result.github.login.toLowerCase() === result.owner.value.toLowerCase();
    if (!result.consistency.match) {
      result.consistency.warning = `GITHUB_OWNER (${result.owner.value}) != authenticated user (${result.github.login})`;
    }
  }

  return result;
}