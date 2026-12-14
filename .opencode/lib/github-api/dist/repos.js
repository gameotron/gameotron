"use strict";
// Repository operations using Octokit REST API
Object.defineProperty(exports, "__esModule", { value: true });
exports.searchRepositories = searchRepositories;
exports.repositoryExists = repositoryExists;
exports.createRepository = createRepository;
exports.ensureRepository = ensureRepository;
exports.getFileContents = getFileContents;
exports.createOrUpdateFile = createOrUpdateFile;
exports.commitFile = commitFile;
const client_js_1 = require("./client.js");
const octokit = (0, client_js_1.createRestClient)();
const owner = (0, client_js_1.getGitHubOwner)();
/**
 * Search for repositories by name
 */
async function searchRepositories(query) {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.search.repos({
            q: `${query} user:${owner}`,
            per_page: 10,
        });
        return {
            items: data.items,
            total_count: data.total_count,
        };
    });
}
/**
 * Check if a repository exists
 */
async function repositoryExists(repoName) {
    // Authoritative existence check first: the search API indexes lazily, so a
    // freshly created private repo is invisible there for a while and a re-run
    // would then try to create it a second time (422 "name already exists").
    try {
        const { data } = await octokit.rest.repos.get({ owner, repo: repoName });
        return data;
    }
    catch {
        // 404 (or any lookup failure) -> fall through to the search index below
    }
    try {
        const result = await searchRepositories(`repo:${repoName}`);
        return result.items.find(r => r.name === repoName) || null;
    }
    catch {
        return null;
    }
}
/**
 * Create a new repository
 */
async function createRepository(name, options = {}) {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.repos.createForAuthenticatedUser({
            name,
            private: options.private ?? true,
            auto_init: options.autoInit ?? true,
        });
        return data;
    });
}
/**
 * Ensure repository exists (create if not found)
 */
async function ensureRepository(name, options = {}) {
    const existing = await repositoryExists(name);
    if (existing) {
        console.log(`[GitHub API] Repository ${owner}/${name} already exists`);
        return existing;
    }
    console.log(`[GitHub API] Creating repository ${owner}/${name}...`);
    try {
        return await createRepository(name, options);
    }
    catch (error) {
        // "name already exists" = created in a previous attempt / race -> reuse
        if (/already exists/i.test(String(error?.message || error))) {
            const again = await repositoryExists(name);
            if (again)
                return again;
        }
        throw error;
    }
}
/**
 * Get file contents from repository
 */
async function getFileContents(repo, path, ref = 'main') {
    try {
        const { data } = await (0, client_js_1.withRetry)(async () => {
            return await octokit.rest.repos.getContent({
                owner,
                repo,
                path,
                ref,
            });
        });
        const fileData = data;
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
    }
    catch (error) {
        const err = error;
        if (err.status === 404) {
            return null;
        }
        throw error;
    }
}
/**
 * Create or update a file in repository
 */
async function createOrUpdateFile(options) {
    const { owner: repoOwner, repo, path, content, message, branch = 'main', sha } = options;
    return (0, client_js_1.withRetry)(async () => {
        const params = {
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
async function commitFile(repo, path, content, message) {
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
    }
    else {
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
//# sourceMappingURL=repos.js.map