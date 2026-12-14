import type { Repository, FileContent, CreateFileOptions, SearchRepositoriesResult } from './types.js';
/**
 * Search for repositories by name
 */
export declare function searchRepositories(query: string): Promise<SearchRepositoriesResult>;
/**
 * Check if a repository exists
 */
export declare function repositoryExists(repoName: string): Promise<Repository | null>;
/**
 * Create a new repository
 */
export declare function createRepository(name: string, options?: {
    private?: boolean;
    autoInit?: boolean;
}): Promise<Repository>;
/**
 * Ensure repository exists (create if not found)
 */
export declare function ensureRepository(name: string, options?: {
    private?: boolean;
    autoInit?: boolean;
}): Promise<Repository>;
/**
 * Get file contents from repository
 */
export declare function getFileContents(repo: string, path: string, ref?: string): Promise<FileContent | null>;
/**
 * Create or update a file in repository
 */
export declare function createOrUpdateFile(options: CreateFileOptions): Promise<{
    sha: string;
    html_url: string;
}>;
/**
 * Commit a file (idempotent: creates if not exists, updates if changed)
 */
export declare function commitFile(repo: string, path: string, content: string | Buffer, message: string): Promise<{
    created: boolean;
    sha: string;
    html_url: string;
}>;
//# sourceMappingURL=repos.d.ts.map