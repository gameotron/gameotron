"use strict";
// Projects v2 operations using GitHub GraphQL API
Object.defineProperty(exports, "__esModule", { value: true });
exports.listProjects = listProjects;
exports.findProjectByTitle = findProjectByTitle;
exports.createProject = createProject;
exports.ensureProjectExists = ensureProjectExists;
exports.listFields = listFields;
exports.createField = createField;
exports.ensureField = ensureField;
exports.listItems = listItems;
exports.createDraftIssue = createDraftIssue;
exports.updateDraftIssue = updateDraftIssue;
exports.editItemField = editItemField;
exports.archiveItem = archiveItem;
exports.convertDraftIssue = convertDraftIssue;
exports.addIssueToProject = addIssueToProject;
exports.getProjectId = getProjectId;
exports.findItemByTitlePrefix = findItemByTitlePrefix;
exports.getFieldId = getFieldId;
exports.getOptionId = getOptionId;
exports.listViews = listViews;
exports.createView = createView;
exports.updateView = updateView;
exports.reorderViews = reorderViews;
exports.findViewByName = findViewByName;
exports.ensureView = ensureView;
exports.ensureViewFirst = ensureViewFirst;
exports.linkRepositoryToProject = linkRepositoryToProject;
exports.getRepositoryIdByOwnerAndName = getRepositoryIdByOwnerAndName;
exports.ensureRepositoryLinkedToProject = ensureRepositoryLinkedToProject;
exports.listIssueTypes = listIssueTypes;
exports.createIssueType = createIssueType;
exports.findIssueTypeByName = findIssueTypeByName;
exports.ensureIssueType = ensureIssueType;
exports.createCustomField = createCustomField;
exports.listCustomFields = listCustomFields;
exports.ensureCustomField = ensureCustomField;
exports.setupProjectWithBoardViewAndTestType = setupProjectWithBoardViewAndTestType;
const client_js_1 = require("./client.js");
const graphql = (0, client_js_1.createGraphQLClient)();
const owner = (0, client_js_1.getGitHubOwner)();
/**
 * GraphQL query fragments
 */
const PROJECT_FIELDS_FRAGMENT = `
  fragment ProjectFields on ProjectV2 {
    id
    number
    title
    owner {
      ... on User { login }
      ... on Organization { login }
    }
    fields(first: 50) {
      nodes {
        ... on ProjectV2Field {
          id
          name
          dataType
        }
        ... on ProjectV2SingleSelectField {
          id
          name
          dataType
          options {
            id
            name
          }
        }
      }
    }
  }
`;
const PROJECT_ITEM_FRAGMENT = `
  fragment ProjectItemFields on ProjectV2Item {
    id
    content {
      __typename
      ... on Issue {
        number
        title
        body
        url
      }
      ... on DraftIssue {
        id
        title
        body
      }
    }
    fieldValues(first: 50) {
      nodes {
        ... on ProjectV2ItemFieldNumberValue {
          id
          field {
            __typename
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name }
            ... on ProjectV2IterationField { id name }
          }
          number
        }
        ... on ProjectV2ItemFieldTextValue {
          id
          field {
            __typename
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name }
            ... on ProjectV2IterationField { id name }
          }
          text
        }
        ... on ProjectV2ItemFieldSingleSelectValue {
          id
          field {
            __typename
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name }
            ... on ProjectV2IterationField { id name }
          }
          name
          optionId
        }
        ... on ProjectV2ItemFieldDateValue {
          id
          field {
            __typename
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name }
            ... on ProjectV2IterationField { id name }
          }
          date
        }
        ... on ProjectV2ItemFieldIterationValue {
          id
          field {
            __typename
            ... on ProjectV2Field { id name }
            ... on ProjectV2SingleSelectField { id name }
            ... on ProjectV2IterationField { id name }
          }
          title
        }
      }
    }
    isArchived
  }
`;
/**
 * Flatten the raw GraphQL item: ProjectV2Item has NO `title` field of its own
 * (it lives on the `content` union) and `field.value` has to be derived from
 * the concrete value type.
 */
function normalizeItem(raw) {
    const fv = raw?.fieldValues?.nodes || [];
    return {
        ...raw,
        title: raw?.content?.title || '',
        content: raw?.content || { __typename: '' },
        fieldValues: {
            nodes: fv.map((v) => ({
                ...v,
                field: { id: v?.field?.id || '', name: v?.field?.name || '' },
                value: v?.number !== undefined && v?.number !== null ? v.number
                    : v?.text !== undefined && v.text !== null ? v.text
                        : v?.name !== undefined && v.name !== null ? v.name
                            : v?.date !== undefined && v.date !== null ? v.date
                                : v?.title !== undefined && v.title !== null ? v.title
                                    : null,
            })),
        },
    };
}
/**
 * List all projects for the owner
 */
async function listProjects() {
    return (0, client_js_1.withRetry)(async () => {
        // `user` and `organization` are queried separately: GitHub resolves an
        // unknown login on the *other* type as a hard error, which would poison
        // the whole combined query (owner may be a user OR an org).
        const q = (which) => `
      query($owner: String!) {
        ${which}(login: $owner) {
          projectsV2(first: 100) {
            nodes {
              ...ProjectFields
            }
          }
        }
      }
      ${PROJECT_FIELDS_FRAGMENT}
    `;
        const collected = [];
        for (const which of ['user', 'organization']) {
            try {
                const data = await graphql(q(which), { owner });
                collected.push(...(data[which]?.projectsV2?.nodes || []));
            }
            catch (error) {
                // "Could not resolve to a User/Organization" is expected for the
                // non-matching half of the owner lookup — skip it, rethrow the rest.
                const msg = String(error?.message || error);
                if (!/Could not resolve to (a|an) (User|Organization)/i.test(msg)) {
                    throw error;
                }
            }
        }
        return collected;
    });
}
/**
 * Find project by exact title match
 */
async function findProjectByTitle(title) {
    const projects = await listProjects();
    return projects.find(p => p.title === title) || null;
}
/**
 * Create a new project
 */
async function createProject(options) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      mutation($ownerId: ID!, $title: String!) {
        createProjectV2(input: { ownerId: $ownerId, title: $title }) {
          projectV2 {
            ...ProjectFields
          }
        }
      }
      ${PROJECT_FIELDS_FRAGMENT}
    `;
        // First get the owner ID
        const ownerId = await getOwnerId(options.owner);
        const data = await graphql(query, { ownerId, title: options.title });
        return data.createProjectV2.projectV2;
    });
}
/**
 * Get owner ID (user or organization)
 */
async function getOwnerId(login) {
    // user + organization resolved separately (see listProjects): a login that
    // matches only one of the two types makes the combined query fail hard.
    for (const which of ['user', 'organization']) {
        const query = `query($login: String!) { ${which}(login: $login) { id } }`;
        try {
            const data = await graphql(query, { login });
            const id = data[which]?.id;
            if (id)
                return id;
        }
        catch (error) {
            const msg = String(error?.message || error);
            if (!/Could not resolve to (a|an) (User|Organization)/i.test(msg))
                throw error;
        }
    }
    return '';
}
/**
 * Ensure project exists (create if not found)
 */
async function ensureProjectExists(title) {
    const existing = await findProjectByTitle(title);
    if (existing) {
        console.log(`[GitHub API] Project "${title}" already exists (number: ${existing.number})`);
        return existing;
    }
    console.log(`[GitHub API] Creating project "${title}"...`);
    return createProject({ owner, title });
}
/**
 * List all fields in a project
 */
async function listFields(projectId) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      query($projectId: ID!) {
        node(id: $projectId) {
          ... on ProjectV2 {
            fields(first: 50) {
              nodes {
                ... on ProjectV2Field {
                  id
                  name
                  dataType
                }
                ... on ProjectV2SingleSelectField {
                  id
                  name
                  dataType
                  options {
                    id
                    name
                  }
                }
              }
            }
          }
        }
      }
    `;
        const data = await graphql(query, { projectId });
        return data.node?.fields?.nodes || [];
    });
}
/**
 * Create a field in a project
 */
async function createField(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, name, dataType, singleSelectOptions } = options;
        let mutation;
        let variables = { projectId, name };
        if (dataType === 'SINGLE_SELECT' && singleSelectOptions) {
            mutation = `
        mutation($projectId: ID!, $name: String!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
          createProjectV2Field(input: { projectId: $projectId, name: $name, dataType: SINGLE_SELECT, singleSelectOptions: $options }) {
            projectV2Field {
              ... on ProjectV2SingleSelectField {
                id
                name
                dataType
                options { id name }
              }
            }
          }
        }
      `;
            variables.options = singleSelectOptions.map((opt, i) => ({ name: opt, color: COLORS[i % COLORS.length] }));
        }
        else {
            mutation = `
        mutation($projectId: ID!, $name: String!, $dataType: ProjectV2CustomFieldType!) {
          createProjectV2Field(input: { projectId: $projectId, name: $name, dataType: $dataType }) {
            projectV2Field {
              ... on ProjectV2Field {
                id
                name
                dataType
              }
            }
          }
        }
      `;
            variables.dataType = dataType;
        }
        const data = await graphql(mutation, variables);
        return data.createProjectV2Field.projectV2Field;
    });
}
// Colors for single select options
const COLORS = [
    'D73A4A', 'E99695', 'FBCA04', '0E8A16', '006B75',
    '1D76DB', '5319E7', 'B60205', 'D4C5F9', 'FEF2C0',
];
/**
 * Ensure field exists (create if not found)
 */
async function ensureField(projectId, name, dataType, singleSelectOptions) {
    const fields = await listFields(projectId);
    const existing = fields.find(f => f.name === name);
    if (existing) {
        return existing;
    }
    console.log(`[GitHub API] Creating field "${name}" (${dataType})...`);
    return createField({ projectId, name, dataType, singleSelectOptions });
}
/**
 * List all items in a project
 */
async function listItems(projectId) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      query($projectId: ID!) {
        node(id: $projectId) {
          ... on ProjectV2 {
            items(first: 100) {
              nodes {
                ...ProjectItemFields
              }
            }
          }
        }
      }
      ${PROJECT_ITEM_FRAGMENT}
    `;
        const data = await graphql(query, { projectId });
        return (data.node?.items?.nodes || []).map(normalizeItem);
    });
}
/**
 * Create a draft issue in a project
 */
async function createDraftIssue(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, title, body } = options;
        const mutation = `
      mutation($projectId: ID!, $title: String!, $body: String!) {
        addProjectV2DraftIssue(input: { projectId: $projectId, title: $title, body: $body }) {
          projectItem {
            id
          }
        }
      }
    `;
        const data = await graphql(mutation, { projectId, title, body });
        return data.addProjectV2DraftIssue.projectItem.id;
    });
}
/**
 * Update an existing draft issue (title and/or body).
 * `draftIssueId` is the DraftIssue content ID, not the project item ID.
 */
async function updateDraftIssue(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { draftIssueId, title, body } = options;
        const mutation = `
      mutation($draftIssueId: ID!, $title: String, $body: String) {
        updateProjectV2DraftIssue(input: { draftIssueId: $draftIssueId, title: $title, body: $body }) {
          draftIssue {
            id
          }
        }
      }
    `;
        await graphql(mutation, { draftIssueId, title, body });
    });
}
/**
 * Edit a field value on a project item
 */
async function editItemField(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, itemId, fieldId, value, valueType } = options;
        let mutation;
        let variables = { projectId, itemId, fieldId };
        switch (valueType) {
            case 'number':
                mutation = `
          mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $value: Float!) {
            updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: { number: $value } }) {
              projectV2Item { id }
            }
          }
        `;
                variables.value = Number(value);
                break;
            case 'text':
                mutation = `
          mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $value: String!) {
            updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: { text: $value } }) {
              projectV2Item { id }
            }
          }
        `;
                variables.value = String(value);
                break;
            case 'single_select':
                mutation = `
          mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $value: String!) {
            updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: { singleSelectOptionId: $value } }) {
              projectV2Item { id }
            }
          }
        `;
                variables.value = String(value);
                break;
            case 'date':
                mutation = `
          mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $value: String!) {
            updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: { date: $value } }) {
              projectV2Item { id }
            }
          }
        `;
                variables.value = String(value);
                break;
            default:
                throw new Error(`Unsupported value type: ${valueType}`);
        }
        await graphql(mutation, variables);
    });
}
/**
 * Archive a project item
 */
async function archiveItem(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, itemId } = options;
        const mutation = `
      mutation($projectId: ID!, $itemId: ID!) {
        archiveProjectV2Item(input: { projectId: $projectId, itemId: $itemId }) {
          item { id isArchived }
        }
      }
    `;
        await graphql(mutation, { projectId, itemId });
    });
}
/**
 * Convert a draft issue to a real issue
 */
async function convertDraftIssue(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { itemId, repoOwner, repoName } = options;
        const mutation = `
      mutation($itemId: ID!, $repositoryId: ID!) {
        convertProjectV2DraftIssueItemToIssue(input: { itemId: $itemId, repositoryId: $repositoryId }) {
          item { id content { __typename ... on Issue { number } } }
        }
      }
    `;
        // Note: The GraphQL API expects a repository ID, not owner/name
        // We need to get the repository ID first
        const repoId = await getRepositoryId(repoOwner, repoName);
        await graphql(mutation, { itemId, repositoryId: repoId });
    });
}
/**
 * Get repository ID from owner and name
 */
async function getRepositoryId(repoOwner, repoName) {
    const query = `
    query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { id }
    }
  `;
    const data = await graphql(query, { owner: repoOwner, name: repoName });
    return data.repository?.id || '';
}
/**
 * Add an existing issue to a project
 */
async function addIssueToProject(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, issueUrl } = options;
        // `addProjectV2ItemById` needs the node ID (I_kw...), never a browser URL.
        let contentId = issueUrl;
        const m = String(issueUrl).match(/https?:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/);
        if (m) {
            const { data } = await (await import('./client.js')).createRestClient().rest.issues.get({
                owner: m[1], repo: m[2], issue_number: parseInt(m[3], 10),
            });
            contentId = data.node_id || contentId;
        }
        const mutation = `
      mutation($projectId: ID!, $contentId: ID!) {
        addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
          item { id }
        }
      }
    `;
        const data = await graphql(mutation, { projectId, contentId });
        return data.addProjectV2ItemById.item.id;
    });
}
/**
 * Get project ID from project number
 */
async function getProjectId(projectNumber) {
    const projects = await listProjects();
    const project = projects.find(p => p.number === projectNumber);
    if (!project) {
        throw new Error(`Project #${projectNumber} not found`);
    }
    return project.id;
}
/**
 * Find item by title prefix
 */
async function findItemByTitlePrefix(projectId, prefix) {
    const items = await listItems(projectId);
    return items.find(item => item.title.startsWith(prefix)) || null;
}
/**
 * Get field ID by name
 */
async function getFieldId(projectId, fieldName) {
    const fields = await listFields(projectId);
    const field = fields.find(f => f.name === fieldName);
    return field?.id || null;
}
/**
 * Get single select option ID by name
 */
async function getOptionId(projectId, fieldName, optionName) {
    const fields = await listFields(projectId);
    const field = fields.find(f => f.name === fieldName);
    if (!field || !field.options)
        return null;
    const option = field.options.find(o => o.name === optionName);
    return option?.id || null;
}
/**
 * PROJECT V2 VIEWS
 */
const VIEW_FRAGMENT = `
  fragment ProjectViewFields on ProjectV2View {
    id
    name
    layout
    number
    visible
  }
`;
/**
 * List all views in a project
 */
async function listViews(projectId) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      query($projectId: ID!) {
        node(id: $projectId) {
          ... on ProjectV2 {
            views(first: 50) {
              nodes {
                ...ProjectViewFields
              }
            }
          }
        }
      }
      ${VIEW_FRAGMENT}
    `;
        const data = await graphql(query, { projectId });
        return data.node?.views?.nodes || [];
    });
}
/**
 * Create a new view in a project
 */
async function createView(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, name, layout } = options;
        const mutation = `
      mutation($projectId: ID!, $name: String!, $layout: ProjectV2ViewLayout!) {
        createProjectV2View(input: { projectId: $projectId, name: $name, layout: $layout }) {
          view {
            ...ProjectViewFields
          }
        }
      }
      ${VIEW_FRAGMENT}
    `;
        const data = await graphql(mutation, { projectId, name, layout });
        return data.createProjectV2View.view;
    });
}
/**
 * Update a view (name and/or layout)
 */
async function updateView(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, viewId, name, layout } = options;
        const mutation = `
      mutation($projectId: ID!, $viewId: ID!, $name: String, $layout: ProjectV2ViewLayout) {
        updateProjectV2View(input: { projectId: $projectId, viewId: $viewId, name: $name, layout: $layout }) {
          view {
            ...ProjectViewFields
          }
        }
      }
      ${VIEW_FRAGMENT}
    `;
        const data = await graphql(mutation, { projectId, viewId, name, layout });
        return data.updateProjectV2View.view;
    });
}
/**
 * Reorder views in a project
 */
async function reorderViews(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, viewIds } = options;
        const mutation = `
      mutation($projectId: ID!, $viewIds: [ID!]!) {
        reorderProjectV2Views(input: { projectId: $projectId, viewIds: $viewIds }) {
          clientMutationId
        }
      }
    `;
        await graphql(mutation, { projectId, viewIds });
    });
}
/**
 * Find view by name
 */
async function findViewByName(projectId, name) {
    const views = await listViews(projectId);
    return views.find(v => v.name === name) || null;
}
/**
 * Ensure a view exists with given name and layout (create if not found)
 */
async function ensureView(projectId, name, layout) {
    const existing = await findViewByName(projectId, name);
    if (existing) {
        // Update layout if different
        if (existing.layout !== layout) {
            console.log(`[GitHub API] Updating view "${name}" layout to ${layout}...`);
            return updateView({ projectId, viewId: existing.id, layout });
        }
        return existing;
    }
    console.log(`[GitHub API] Creating view "${name}" (${layout})...`);
    return createView({ projectId, name, layout });
}
/**
 * Ensure a view exists AND is at first position (move to front if needed)
 */
async function ensureViewFirst(projectId, name, layout) {
    const view = await ensureView(projectId, name, layout);
    // Get all views and check if our view is first
    const views = await listViews(projectId);
    if (views[0]?.id !== view.id) {
        // Reorder: move our view to front
        const newOrder = [view.id, ...views.filter(v => v.id !== view.id).map(v => v.id)];
        console.log(`[GitHub API] Moving view "${name}" to first position...`);
        await reorderViews({ projectId, viewIds: newOrder });
    }
    return view;
}
/**
 * REPOSITORY-PROJECT LINKING
 */
/**
 * Link a repository to a project (add to repo's projects tab)
 */
async function linkRepositoryToProject(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, repositoryId, viewId } = options;
        const mutation = `
      mutation($projectId: ID!, $repositoryId: ID!, $viewId: ID) {
        addProjectV2Repository(input: { projectId: $projectId, repositoryId: $repositoryId, viewId: $viewId }) {
          projectV2Repository { id }
        }
      }
    `;
        await graphql(mutation, { projectId, repositoryId, viewId });
    });
}
/**
 * Get repository ID from owner and name
 */
async function getRepositoryIdByOwnerAndName(repoOwner, repoName) {
    const query = `
    query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { id }
    }
  `;
    const data = await graphql(query, { owner: repoOwner, name: repoName });
    return data.repository?.id || '';
}
/**
 * Ensure repository is linked to project with specific view
 */
async function ensureRepositoryLinkedToProject(projectId, repoOwner, repoName, viewId) {
    const repoId = await getRepositoryIdByOwnerAndName(repoOwner, repoName);
    if (!repoId) {
        throw new Error(`Repository ${repoOwner}/${repoName} not found`);
    }
    console.log(`[GitHub API] Linking repository ${repoOwner}/${repoName} to project...`);
    await linkRepositoryToProject({ projectId, repositoryId: repoId, viewId });
}
/**
 * CUSTOM ISSUE TYPES
 */
const ISSUE_TYPE_FRAGMENT = `
  fragment IssueTypeFields on IssueType {
    id
    name
    description
    color
    icon
  }
`;
/**
 * List issue types in a project
 */
async function listIssueTypes(projectId) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      query($projectId: ID!) {
        node(id: $projectId) {
          ... on ProjectV2 {
            issueTypes(first: 50) {
              nodes {
                ...IssueTypeFields
              }
            }
          }
        }
      }
      ${ISSUE_TYPE_FRAGMENT}
    `;
        const data = await graphql(query, { projectId });
        return data.node?.issueTypes?.nodes || [];
    });
}
/**
 * Create a custom issue type in a project
 */
async function createIssueType(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, name, description, color, icon } = options;
        const mutation = `
      mutation($projectId: ID!, $name: String!, $description: String, $color: String, $icon: String) {
        createIssueType(input: { projectId: $projectId, name: $name, description: $description, color: $color, icon: $icon }) {
          issueType {
            ...IssueTypeFields
          }
        }
      }
      ${ISSUE_TYPE_FRAGMENT}
    `;
        const data = await graphql(mutation, { projectId, name, description, color, icon });
        return data.createIssueType.issueType;
    });
}
/**
 * Find issue type by name
 */
async function findIssueTypeByName(projectId, name) {
    const types = await listIssueTypes(projectId);
    return types.find(t => t.name === name) || null;
}
/**
 * Ensure issue type exists
 */
async function ensureIssueType(projectId, name, description, color, icon) {
    const existing = await findIssueTypeByName(projectId, name);
    if (existing)
        return existing;
    console.log(`[GitHub API] Creating issue type "${name}"...`);
    return createIssueType({ projectId, name, description, color, icon });
}
/**
 * Create a custom field on an issue type
 */
async function createCustomField(options) {
    return (0, client_js_1.withRetry)(async () => {
        const { projectId, issueTypeId, name, dataType, singleSelectOptions } = options;
        let mutation;
        let variables = { projectId, issueTypeId, name };
        if (dataType === 'SINGLE_SELECT' && singleSelectOptions) {
            mutation = `
        mutation($projectId: ID!, $issueTypeId: ID!, $name: String!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
          createProjectV2Field(input: { projectId: $projectId, issueTypeId: $issueTypeId, name: $name, dataType: SINGLE_SELECT, singleSelectOptions: $options }) {
            projectV2Field {
              ... on ProjectV2SingleSelectField {
                id
                name
                dataType
                options { id name }
              }
            }
          }
        }
      `;
            variables.options = singleSelectOptions.map((opt, i) => ({ name: opt, color: COLORS[i % COLORS.length] }));
        }
        else {
            mutation = `
        mutation($projectId: ID!, $issueTypeId: ID!, $name: String!, $dataType: ProjectV2CustomFieldType!) {
          createProjectV2Field(input: { projectId: $projectId, issueTypeId: $issueTypeId, name: $name, dataType: $dataType }) {
            projectV2Field {
              ... on ProjectV2Field {
                id
                name
                dataType
              }
            }
          }
        }
      `;
            variables.dataType = dataType;
        }
        const data = await graphql(mutation, variables);
        return data.createProjectV2Field.projectV2Field;
    });
}
/**
 * List custom fields for an issue type
 */
async function listCustomFields(projectId, issueTypeId) {
    return (0, client_js_1.withRetry)(async () => {
        const query = `
      query($projectId: ID!, $issueTypeId: ID!) {
        node(id: $projectId) {
          ... on ProjectV2 {
            issueType(id: $issueTypeId) {
              fields(first: 50) {
                nodes {
                  ... on ProjectV2Field {
                    id
                    name
                    dataType
                  }
                  ... on ProjectV2SingleSelectField {
                    id
                    name
                    dataType
                    options { id name }
                  }
                }
              }
            }
          }
        }
      }
    `;
        const data = await graphql(query, { projectId, issueTypeId });
        return data.node?.issueType?.fields?.nodes || [];
    });
}
/**
 * Ensure custom field exists on issue type
 */
async function ensureCustomField(projectId, issueTypeId, name, dataType, singleSelectOptions) {
    const fields = await listCustomFields(projectId, issueTypeId);
    const existing = fields.find(f => f.name === name);
    if (existing)
        return existing;
    console.log(`[GitHub API] Creating custom field "${name}" (${dataType}) on issue type...`);
    return createCustomField({ projectId, issueTypeId, name, dataType, singleSelectOptions });
}
async function setupProjectWithBoardViewAndTestType(options) {
    const { projectTitle, repoOwner, repoName, boardViewName = 'board', } = options;
    // 1. Ensure project exists
    const project = await ensureProjectExists(projectTitle);
    // 2. Ensure board view exists and is first
    const boardView = await ensureViewFirst(project.id, boardViewName, 'BOARD');
    // 3. Link repository to project with the board view
    await ensureRepositoryLinkedToProject(project.id, repoOwner, repoName, boardView.id);
    // 4. Create Test issue type
    const testIssueType = await ensureIssueType(project.id, 'Test', 'Test case execution results', '0E8A16', // green
    'check-circle');
    // 5. Create Status field on Test issue type with PASS, FAIL, BLOCKED, SKIPPED
    const statusField = await ensureCustomField(project.id, testIssueType.id, 'Status', 'SINGLE_SELECT', ['PASS', 'FAIL', 'BLOCKED', 'SKIPPED']);
    console.log(`[GitHub API] Project setup complete: ${projectTitle}`);
    console.log(`  - Board view: ${boardView.name} (${boardView.layout}) at position 1`);
    console.log(`  - Repository linked: ${repoOwner}/${repoName}`);
    console.log(`  - Test issue type: ${testIssueType.name}`);
    console.log(`  - Status field: ${statusField.name} with options: PASS, FAIL, BLOCKED, SKIPPED`);
    return {
        project,
        boardView,
        testIssueType,
        statusField,
    };
}
//# sourceMappingURL=projects.js.map