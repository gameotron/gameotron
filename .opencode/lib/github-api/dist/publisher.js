"use strict";
// Deterministic publisher: executes a declarative queue of GitHub operations.
//
// This is the ONLY place where the shared GitHub client is driven by the
// pipeline. Agents never call Octokit directly; they either hand a queue to
// `runOps()` or use one of the phase commands in `phase.ts` (via ghx.mjs).
//
// Design rules:
// - every op is idempotent (re-running the same queue is safe)
// - one failed op never aborts the rest (additive publishing); `strict` mode
//   can turn the first failure into an error for tests/preflight
// - IDs (project/field/option/item) are resolved fresh and cached per process
// - no file content needs to transit the model context: `file.commit` reads
//   the source file from disk
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runOps = runOps;
const node_path_1 = __importDefault(require("node:path"));
const node_fs_1 = __importDefault(require("node:fs"));
const repos_js_1 = require("./repos.js");
const binary_js_1 = require("./binary.js");
const projects_js_1 = require("./projects.js");
const issues_js_1 = require("./issues.js");
const phase_js_1 = require("./phase.js");
function inc(counts, key) {
    counts[key] = (counts[key] || 0) + 1;
}
class PublisherContext {
    baseDir;
    repoEnsured = new Set();
    projects = null;
    fieldCache = new Map();
    itemCache = new Map();
    issueCache = new Map();
    labelCache = new Set();
    issueTypeCache = new Map();
    constructor(baseDir) {
        this.baseDir = baseDir;
    }
    resolveSource(source) {
        return node_path_1.default.isAbsolute(source) ? source : node_path_1.default.resolve(this.baseDir, source);
    }
    async ensureRepo(repo) {
        if (this.repoEnsured.has(repo))
            return;
        await (0, repos_js_1.ensureRepository)(repo, { private: true, autoInit: true });
        this.repoEnsured.add(repo);
    }
    async ensureProject(title) {
        if (!this.projects)
            this.projects = await (0, projects_js_1.listProjects)();
        const found = this.projects.find((p) => p.title === title);
        if (found)
            return found;
        const created = await (0, projects_js_1.ensureProjectExists)(title);
        this.projects = [...this.projects, created];
        return created;
    }
    async issueType(repo, name) {
        const key = `${repo}\u0000${name}`;
        if (this.issueTypeCache.has(key))
            return this.issueTypeCache.get(key) ?? null;
        const type = await (0, projects_js_1.ensureIssueType)(process.env.GITHUB_OWNER || '', repo, name);
        this.issueTypeCache.set(key, type);
        return type;
    }
    async fields(project) {
        const cached = this.fieldCache.get(project.id);
        if (cached)
            return cached;
        const fields = await (0, projects_js_1.listFields)(project.id);
        this.fieldCache.set(project.id, fields);
        return fields;
    }
    async ensureField(project, name, dataType, options) {
        const fields = await this.fields(project);
        const existing = fields.find((f) => f.name === name);
        if (existing)
            return existing;
        const created = await (0, projects_js_1.ensureField)(project.id, name, dataType, options);
        this.fieldCache.set(project.id, [...fields, created]);
        return created;
    }
    async items(project, refresh = false) {
        const cached = this.itemCache.get(project.id);
        if (cached && !refresh)
            return cached;
        const items = await (0, projects_js_1.listItems)(project.id);
        this.itemCache.set(project.id, items);
        return items;
    }
    setItems(project, items) {
        this.itemCache.set(project.id, items);
    }
    async issues(repo) {
        const cached = this.issueCache.get(repo);
        if (cached)
            return cached;
        const issues = await (0, issues_js_1.listIssues)(repo, 'all');
        this.issueCache.set(repo, issues);
        return issues;
    }
    rememberIssue(repo, issue) {
        const list = this.issueCache.get(repo);
        if (list)
            list.push(issue);
        else
            this.issueCache.set(repo, [issue]);
    }
    /** Keep cached issue/board titles in sync after a rename. */
    retitleIssue(repo, oldTitle, newTitle) {
        const issues = this.issueCache.get(repo);
        if (issues) {
            const found = issues.find((i) => i.title === oldTitle);
            if (found)
                found.title = newTitle;
        }
        for (const items of this.itemCache.values()) {
            for (const item of items) {
                if (item.title === oldTitle)
                    item.title = newTitle;
            }
        }
    }
    async ensureLabel(repo, name, color, description) {
        const key = `${repo}\u0000${name}`;
        if (this.labelCache.has(key))
            return;
        await (0, issues_js_1.ensureLabel)({ owner: process.env.GITHUB_OWNER || '', repo, name, color, description });
        this.labelCache.add(key);
    }
}
function findItem(items, opts) {
    if (opts.title) {
        const candidates = [opts.title, ...(opts.altTitles || [])];
        const exact = items.find((i) => candidates.includes(i.title));
        if (exact)
            return exact;
    }
    if (opts.titlePrefix) {
        return items.find((i) => i.title.startsWith(opts.titlePrefix));
    }
    return undefined;
}
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
/**
 * Execute a queue of publish operations.
 * Never throws for per-op failures unless `strict` is set.
 */
async function runOps(ops, options = {}) {
    const started = Date.now();
    const counts = {};
    const errors = [];
    const files = [];
    const label = options.label || 'publish';
    const summary = {
        label,
        runId: options.runId,
        repo: options.repo,
        project: options.project,
        mode: options.dryRun ? 'dry-run' : 'apply',
        startedAt: new Date(started).toISOString(),
        durationMs: 0,
        ops: { total: ops.length, ok: 0, failed: 0 },
        counts,
        errors,
        files,
    };
    if (options.dryRun) {
        summary.ops.ok = ops.length;
        summary.durationMs = Date.now() - started;
        return summary;
    }
    const ctx = new PublisherContext(options.baseDir || process.cwd());
    for (let index = 0; index < ops.length; index++) {
        const op = ops[index];
        const opLabel = describeOp(op);
        try {
            await executeOp(ctx, op, { counts, files });
            summary.ops.ok++;
        }
        catch (error) {
            summary.ops.failed++;
            errors.push({ index, op: op.op, label: opLabel, message: errorMessage(error) });
            if (options.strict)
                break;
        }
    }
    summary.durationMs = Date.now() - started;
    return summary;
}
function describeOp(op) {
    switch (op.op) {
        case 'repo.ensure':
            return `repo ${op.repo}`;
        case 'file.commit':
            return `file ${op.path}`;
        case 'readme.sync':
            return `readme ${op.repo}`;
        case 'project.ensure':
            return `project ${op.title}`;
        case 'project.field.ensure':
            return `field ${op.name}`;
        case 'issue.ensure':
            return `issue ${op.title}`;
        case 'issue.status':
            return `status ${op.title} -> ${op.status}`;
        case 'draft.ensure':
            return `draft ${op.title}`;
        case 'draft.convert':
            return `convert ${op.title || op.titlePrefix || ''}`;
        case 'item.archive':
            return `archive ${op.titlePrefix}`;
        case 'item.field.set':
            return `field ${op.field} @ ${op.title || op.titlePrefix || ''}`;
    }
}
async function executeOp(ctx, op, state) {
    const { counts, files } = state;
    switch (op.op) {
        case 'repo.ensure': {
            await ctx.ensureRepo(op.repo);
            inc(counts, 'repo.ensured');
            return;
        }
        case 'file.commit': {
            const source = op.source ? ctx.resolveSource(op.source) : undefined;
            let content;
            if (source) {
                if (!node_fs_1.default.existsSync(source)) {
                    if (op.optional) {
                        inc(counts, 'file.skipped');
                        return;
                    }
                    throw new Error(`source file not found: ${source}`);
                }
                // Binary sources (screenshots etc.) must be committed byte-exact:
                // a UTF-8 read would corrupt them into replacement characters.
                const raw = node_fs_1.default.readFileSync(source);
                content = (0, binary_js_1.shouldCommitAsBinary)(op.path, raw) ? raw : raw.toString('utf8');
            }
            else if (typeof op.content === 'string') {
                content = op.content;
            }
            else {
                throw new Error('file.commit needs source or content');
            }
            const result = await (0, repos_js_1.commitFile)(op.repo, op.path, content, op.message);
            if (result.created)
                inc(counts, 'file.created');
            else if (result.html_url)
                inc(counts, 'file.updated');
            else
                inc(counts, 'file.unchanged');
            files.push(op.path);
            return;
        }
        case 'readme.sync': {
            const source = ctx.resolveSource(op.source);
            if (!node_fs_1.default.existsSync(source)) {
                inc(counts, 'readme.skipped');
                return;
            }
            const description = node_fs_1.default.readFileSync(source, 'utf8');
            const current = await (0, repos_js_1.getFileContents)(op.repo, 'README.md');
            const merged = (0, phase_js_1.mergeReadmeContent)(current ? current.content : null, description, op.markers?.start, op.markers?.end);
            const result = await (0, repos_js_1.commitFile)(op.repo, 'README.md', merged, op.message || 'Update README from description.txt');
            if (result.created)
                inc(counts, 'readme.created');
            else if (result.html_url)
                inc(counts, 'readme.updated');
            else
                inc(counts, 'readme.unchanged');
            files.push('README.md');
            return;
        }
        case 'project.ensure': {
            await ctx.ensureProject(op.title);
            inc(counts, 'project.ensured');
            return;
        }
        case 'project.field.ensure': {
            const project = await ctx.ensureProject(op.project);
            await ctx.ensureField(project, op.name, op.dataType, op.options);
            inc(counts, 'field.ensured');
            return;
        }
        case 'issue.ensure': {
            await ctx.ensureRepo(op.repo);
            const labels = op.labels || [];
            for (const name of labels) {
                const color = op.labelColors?.[name];
                if (!color)
                    continue;
                await ctx.ensureLabel(op.repo, name, color, op.labelDescriptions?.[name]);
            }
            const existingIssues = await ctx.issues(op.repo);
            const candidates = [op.title, ...(op.altTitles || [])];
            let issue = existingIssues.find((i) => candidates.includes(i.title));
            if (issue) {
                inc(counts, 'issue.reused');
                if (op.updateBody && issue.body !== op.body) {
                    issue = await (0, issues_js_1.editIssue)(op.repo, issue.number, { body: op.body });
                    inc(counts, 'issue.body.updated');
                }
            }
            else {
                issue = await (0, issues_js_1.createIssue)({
                    owner: process.env.GITHUB_OWNER || '',
                    repo: op.repo,
                    title: op.title,
                    body: op.body,
                    labels,
                });
                ctx.rememberIssue(op.repo, issue);
                inc(counts, 'issue.created');
            }
            if (op.issueType) {
                let assigned = false;
                if (issue.node_id) {
                    const type = await ctx.issueType(op.repo, op.issueType);
                    if (type) {
                        try {
                            await (0, projects_js_1.setIssueType)(issue.node_id, type.id);
                            inc(counts, 'issue.typed');
                            assigned = true;
                        }
                        catch (error) {
                            console.warn(`[GitHub API] WARNING: could not assign issue type "${op.issueType}" ` +
                                `to "${issue.title}": ${errorMessage(error)}`);
                            inc(counts, 'issue.type.failed');
                        }
                    }
                    else {
                        inc(counts, 'issue.type.unavailable');
                    }
                }
                if (!assigned && op.issueTypeFallback) {
                    if (issue.node_id) {
                        const fallback = await ctx.issueType(op.repo, op.issueTypeFallback);
                        if (fallback) {
                            try {
                                await (0, projects_js_1.setIssueType)(issue.node_id, fallback.id);
                                inc(counts, 'issue.typed');
                            }
                            catch (error) {
                                console.warn(`[GitHub API] WARNING: could not assign fallback issue type ` +
                                    `"${op.issueTypeFallback}" to "${issue.title}": ${errorMessage(error)}`);
                                inc(counts, 'issue.type.failed');
                            }
                        }
                    }
                    if (op.titleFallbackPrefix && !issue.title.startsWith(op.titleFallbackPrefix)) {
                        const newTitle = `${op.titleFallbackPrefix}${issue.title}`;
                        await (0, issues_js_1.editIssue)(op.repo, issue.number, { title: newTitle });
                        ctx.retitleIssue(op.repo, issue.title, newTitle);
                        issue = { ...issue, title: newTitle };
                        inc(counts, 'issue.retitled');
                    }
                }
            }
            if (op.addToProject) {
                const project = await ctx.ensureProject(op.addToProject);
                let items = await ctx.items(project);
                const alreadyOnBoard = items.some((i) => i.content?.url === issue.html_url || i.title === issue.title);
                if (alreadyOnBoard) {
                    inc(counts, 'board.present');
                }
                else {
                    const itemId = await (0, projects_js_1.addIssueToProject)({
                        projectId: project.id,
                        issueUrl: issue.html_url,
                    });
                    items = [
                        ...items,
                        {
                            id: itemId,
                            title: issue.title,
                            content: { __typename: 'Issue', url: issue.html_url },
                            fieldValues: { nodes: [] },
                            isArchived: false,
                        },
                    ];
                    ctx.setItems(project, items);
                    inc(counts, 'board.added');
                }
            }
            return;
        }
        case 'issue.status': {
            const project = await ctx.ensureProject(op.project);
            const fieldName = op.field || 'Status';
            const fields = await ctx.fields(project);
            const field = fields.find((f) => f.name === fieldName);
            if (!field)
                throw new Error(`field "${fieldName}" not found on project "${op.project}"`);
            const option = field.options?.find((o) => o.name === op.status);
            if (!option)
                throw new Error(`status option "${op.status}" not found`);
            const items = await ctx.items(project);
            const item = findItem(items, { title: op.title, altTitles: op.altTitles });
            if (!item)
                throw new Error(`board item not found: ${op.title}`);
            await (0, projects_js_1.editItemField)({
                projectId: project.id,
                itemId: item.id,
                fieldId: field.id,
                value: option.id,
                valueType: 'single_select',
            });
            inc(counts, 'status.set');
            return;
        }
        case 'draft.ensure': {
            const project = await ctx.ensureProject(op.project);
            const items = await ctx.items(project);
            const existing = findItem(items, { title: op.title, titlePrefix: op.titlePrefix });
            if (existing) {
                // Refresh the body of a reused draft (e.g. the Audio/Visual Direction
                // drafts are pre-created when their phase starts and filled at
                // checkpoint A). Never touch real issues — they may have been
                // converted from a draft on purpose.
                if (op.body !== undefined && existing.content?.__typename === 'DraftIssue') {
                    const draftIssueId = existing.content.id;
                    if (draftIssueId && existing.content.body !== op.body) {
                        // Pass the current title explicitly so only the body changes
                        // (checkpoint A reuses a differently-suffixed Phase-4 title).
                        await (0, projects_js_1.updateDraftIssue)({ draftIssueId, title: existing.title, body: op.body });
                        inc(counts, 'draft.updated');
                        return;
                    }
                }
                inc(counts, 'draft.reused');
                return;
            }
            const id = await (0, projects_js_1.createDraftIssue)({ projectId: project.id, title: op.title, body: op.body });
            ctx.setItems(project, [
                ...items,
                {
                    id,
                    title: op.title,
                    content: { __typename: 'DraftIssue', title: op.title, body: op.body },
                    fieldValues: { nodes: [] },
                    isArchived: false,
                },
            ]);
            inc(counts, 'draft.created');
            return;
        }
        case 'draft.convert': {
            const project = await ctx.ensureProject(op.project);
            const items = await ctx.items(project);
            const item = findItem(items, { title: op.title, titlePrefix: op.titlePrefix });
            if (!item) {
                inc(counts, 'draft.missing');
                return;
            }
            if (item.content?.__typename !== 'DraftIssue') {
                inc(counts, 'draft.alreadyConverted');
                return;
            }
            await (0, projects_js_1.convertDraftIssue)({
                itemId: item.id,
                repoOwner: process.env.GITHUB_OWNER || '',
                repoName: op.repo,
            });
            item.content = { __typename: 'Issue' };
            inc(counts, 'draft.converted');
            return;
        }
        case 'item.archive': {
            const project = await ctx.ensureProject(op.project);
            const items = await ctx.items(project);
            const keep = new Set(op.keep || []);
            let archived = 0;
            for (const item of items) {
                if (!item.title.startsWith(op.titlePrefix))
                    continue;
                if (item.isArchived)
                    continue;
                if (keep.has(item.title))
                    continue;
                if (op.keepPrefixes?.some((p) => item.title.startsWith(p)))
                    continue;
                // Only drafts are collapsed: real issues are tracking objects and must
                // keep their status (they are never archived by the publisher).
                if (item.content?.__typename && item.content.__typename !== 'DraftIssue')
                    continue;
                await (0, projects_js_1.archiveItem)({ projectId: project.id, itemId: item.id });
                item.isArchived = true;
                archived++;
            }
            counts['item.archived'] = (counts['item.archived'] || 0) + archived;
            return;
        }
        case 'item.field.set': {
            const project = await ctx.ensureProject(op.project);
            const fields = await ctx.fields(project);
            const field = fields.find((f) => f.name === op.field);
            if (!field)
                throw new Error(`field "${op.field}" not found on project "${op.project}"`);
            const items = await ctx.items(project);
            const item = findItem(items, { title: op.title, titlePrefix: op.titlePrefix });
            if (!item)
                throw new Error(`board item not found: ${op.title || op.titlePrefix}`);
            let value = op.value;
            if (op.valueType === 'single_select') {
                const option = field.options?.find((o) => o.name === String(op.value));
                if (!option)
                    throw new Error(`option "${op.value}" not found on field "${op.field}"`);
                value = option.id;
            }
            await (0, projects_js_1.editItemField)({
                projectId: project.id,
                itemId: item.id,
                fieldId: field.id,
                value,
                valueType: op.valueType,
            });
            inc(counts, 'field.set');
            return;
        }
    }
}
//# sourceMappingURL=publisher.js.map