"use strict";
// Issue operations using Octokit REST API
Object.defineProperty(exports, "__esModule", { value: true });
exports.listIssues = listIssues;
exports.getIssueByTitle = getIssueByTitle;
exports.createIssue = createIssue;
exports.createOrGetIssue = createOrGetIssue;
exports.closeIssue = closeIssue;
exports.editIssue = editIssue;
exports.ensureLabel = ensureLabel;
exports.addLabelsToIssue = addLabelsToIssue;
exports.removeLabelFromIssue = removeLabelFromIssue;
exports.getIssueComments = getIssueComments;
exports.createIssueComment = createIssueComment;
const client_js_1 = require("./client.js");
const octokit = (0, client_js_1.createRestClient)();
const owner = (0, client_js_1.getGitHubOwner)();
/**
 * List issues in a repository
 */
async function listIssues(repo, state = 'all') {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.issues.listForRepo({
            owner,
            repo,
            state,
            per_page: 100,
        });
        return data;
    });
}
/**
 * Get issue by exact title match (for idempotency)
 */
async function getIssueByTitle(repo, title) {
    const issues = await listIssues(repo, 'all');
    return issues.find(issue => issue.title === title) || null;
}
/**
 * Create a new issue
 */
async function createIssue(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { owner: repoOwner, repo, title, body, labels = [] } = options;
        const { data } = await octokit.rest.issues.create({
            owner: repoOwner,
            repo,
            title,
            body,
            labels,
        });
        return data;
    });
}
/**
 * Create or get existing issue by title (idempotent)
 */
async function createOrGetIssue(options) {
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
async function closeIssue(repo, issueNumber) {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.issues.update({
            owner,
            repo,
            issue_number: issueNumber,
            state: 'closed',
        });
        return data;
    });
}
/**
 * Edit an issue
 */
async function editIssue(repo, issueNumber, updates) {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.issues.update({
            owner,
            repo,
            issue_number: issueNumber,
            title: updates.title,
            body: updates.body,
            state: updates.state,
        });
        return data;
    });
}
/**
 * Ensure a label exists (create if not found)
 */
async function ensureLabel(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { owner: repoOwner, repo, name, color, description } = options;
        try {
            const { data } = await octokit.rest.issues.getLabel({
                owner: repoOwner,
                repo,
                name,
            });
            return data;
        }
        catch (error) {
            const err = error;
            if (err.status === 404) {
                console.log(`[GitHub API] Creating label "${name}"...`);
                const { data } = await octokit.rest.issues.createLabel({
                    owner: repoOwner,
                    repo,
                    name,
                    color,
                    description,
                });
                return data;
            }
            throw error;
        }
    });
}
/**
 * Add labels to an issue
 */
async function addLabelsToIssue(repo, issueNumber, labels) {
    return (0, client_js_1.withRetry)(async () => {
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
async function removeLabelFromIssue(repo, issueNumber, label) {
    return (0, client_js_1.withRetry)(async () => {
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
async function getIssueComments(repo, issueNumber) {
    return (0, client_js_1.withRetry)(async () => {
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
async function createIssueComment(repo, issueNumber, body) {
    return (0, client_js_1.withRetry)(async () => {
        const { data } = await octokit.rest.issues.createComment({
            owner,
            repo,
            issue_number: issueNumber,
            body,
        });
        return data;
    });
}
//# sourceMappingURL=issues.js.map