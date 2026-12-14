// Projects v2 operations using GitHub GraphQL API

import { createGraphQLClient, getGitHubOwner, withRetry, formatError } from './client.js';
import type {
  ProjectV2,
  ProjectField,
  ProjectItem,
  CreateProjectOptions,
  CreateFieldOptions,
  CreateDraftIssueOptions,
  EditItemFieldOptions,
  ArchiveItemOptions,
  ConvertDraftIssueOptions,
  AddIssueToProjectOptions,
  FieldValueType,
  ProjectView,
  CreateViewOptions,
  UpdateViewOptions,
  ReorderViewsOptions,
  LinkRepositoryToProjectOptions,
  CreateIssueTypeOptions,
  IssueType,
  CreateCustomFieldOptions,
  CustomField,
} from './types.js';

const graphql = createGraphQLClient();
const owner = getGitHubOwner();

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
function normalizeItem(raw: any): ProjectItem {
  const fv = raw?.fieldValues?.nodes || [];
  return {
    ...raw,
    title: raw?.content?.title || '',
    content: raw?.content || { __typename: '' },
    fieldValues: {
      nodes: fv.map((v: any) => ({
        ...v,
        field: { id: v?.field?.id || '', name: v?.field?.name || '' },
        value:
          v?.number !== undefined && v?.number !== null ? v.number
          : v?.text !== undefined && v.text !== null ? v.text
          : v?.name !== undefined && v.name !== null ? v.name
          : v?.date !== undefined && v.date !== null ? v.date
          : v?.title !== undefined && v.title !== null ? v.title
          : null,
      })),
    },
  } as ProjectItem;
}

/**
 * List all projects for the owner
 */
export async function listProjects(): Promise<ProjectV2[]> {
  return withRetry(async () => {
    // `user` and `organization` are queried separately: GitHub resolves an
    // unknown login on the *other* type as a hard error, which would poison
    // the whole combined query (owner may be a user OR an org).
    const q = (which: 'user' | 'organization') => `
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

    const collected: ProjectV2[] = [];
    for (const which of ['user', 'organization'] as const) {
      try {
        const data = await graphql(q(which), { owner }) as Record<
          string,
          { projectsV2?: { nodes: ProjectV2[] } } | null | undefined
        >;
        collected.push(...(data[which]?.projectsV2?.nodes || []));
      } catch (error) {
        // "Could not resolve to a User/Organization" is expected for the
        // non-matching half of the owner lookup — skip it, rethrow the rest.
        const msg = String((error as Error)?.message || error);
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
export async function findProjectByTitle(title: string): Promise<ProjectV2 | null> {
  const projects = await listProjects();
  return projects.find(p => p.title === title) || null;
}

/**
 * Create a new project
 */
export async function createProject(options: CreateProjectOptions): Promise<ProjectV2> {
  return withRetry(async () => {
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
    const data = await graphql(query, { ownerId, title: options.title }) as {
      createProjectV2: { projectV2: ProjectV2 };
    };
    return data.createProjectV2.projectV2;
  });
}

/**
 * Get owner ID (user or organization)
 */
async function getOwnerId(login: string): Promise<string> {
  // user + organization resolved separately (see listProjects): a login that
  // matches only one of the two types makes the combined query fail hard.
  for (const which of ['user', 'organization'] as const) {
    const query = `query($login: String!) { ${which}(login: $login) { id } }`;
    try {
      const data = await graphql(query, { login }) as Record<string, { id: string } | null | undefined>;
      const id = data[which]?.id;
      if (id) return id;
    } catch (error) {
      const msg = String((error as Error)?.message || error);
      if (!/Could not resolve to (a|an) (User|Organization)/i.test(msg)) throw error;
    }
  }
  return '';
}

/**
 * Ensure project exists (create if not found)
 */
export async function ensureProjectExists(title: string): Promise<ProjectV2> {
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
export async function listFields(projectId: string): Promise<ProjectField[]> {
  return withRetry(async () => {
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

    const data = await graphql(query, { projectId }) as {
      node?: { fields?: { nodes: ProjectField[] } };
    };
    return data.node?.fields?.nodes || [];
  });
}

/**
 * Create a field in a project
 */
export async function createField(options: CreateFieldOptions): Promise<ProjectField> {
  return withRetry(async () => {
    const { projectId, name, dataType, singleSelectOptions } = options;

    let mutation: string;
    let variables: any = { projectId, name };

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
    } else {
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

    const data = await graphql(mutation, variables) as {
      createProjectV2Field: { projectV2Field: ProjectField };
    };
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
export async function ensureField(
  projectId: string,
  name: string,
  dataType: string,
  singleSelectOptions?: string[]
): Promise<ProjectField> {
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
export async function listItems(projectId: string): Promise<ProjectItem[]> {
  return withRetry(async () => {
    // Paginate: run boards grow past 100 items (concepts + testcases + bugs),
    // and a single `items(first: 100)` page silently drops the rest, which made
    // later status updates fail with "board item not found".
    const query = `
      query($projectId: ID!, $cursor: String) {
        node(id: $projectId) {
          ... on ProjectV2 {
            items(first: 100, after: $cursor) {
              nodes {
                ...ProjectItemFields
              }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }
      ${PROJECT_ITEM_FRAGMENT}
    `;

    const collected: any[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 20; page++) {
      const data = await graphql(query, { projectId, cursor }) as {
        node?: {
          items?: {
            nodes: any[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          };
        };
      };
      const items = data.node?.items;
      collected.push(...(items?.nodes || []));
      if (!items?.pageInfo?.hasNextPage || !items.pageInfo.endCursor) break;
      cursor = items.pageInfo.endCursor;
    }
    return collected.map(normalizeItem);
  });
}

/**
 * Create a draft issue in a project
 */
export async function createDraftIssue(options: CreateDraftIssueOptions): Promise<string> {
  return withRetry(async () => {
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

    const data = await graphql(mutation, { projectId, title, body }) as {
      addProjectV2DraftIssue: { projectItem: { id: string } };
    };
    return data.addProjectV2DraftIssue.projectItem.id;
  });
}

/**
 * Update an existing draft issue (title and/or body).
 * `draftIssueId` is the DraftIssue content ID, not the project item ID.
 */
export async function updateDraftIssue(options: {
  draftIssueId: string;
  title?: string;
  body?: string;
}): Promise<void> {
  return withRetry(async () => {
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
export async function editItemField(options: EditItemFieldOptions): Promise<void> {
  return withRetry(async () => {
    const { projectId, itemId, fieldId, value, valueType } = options;

    let mutation: string;
    let variables: any = { projectId, itemId, fieldId };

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
export async function archiveItem(options: ArchiveItemOptions): Promise<void> {
  return withRetry(async () => {
    const { projectId, itemId } = options;

    const mutation = `
      mutation($projectId: ID!, $itemId: ID!) {
        archiveProjectV2Item(input: { projectId: $projectId, itemId: $itemId }) {
          item { id isArchived }
        }
      }
    `;

    await graphql(mutation, { projectId, itemId }) as { archiveProjectV2Item: { item: { id: string; isArchived: boolean } } };
  });
}

/**
 * Convert a draft issue to a real issue
 */
export async function convertDraftIssue(options: ConvertDraftIssueOptions): Promise<void> {
  return withRetry(async () => {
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
    
    await graphql(mutation, { itemId, repositoryId: repoId }) as { convertProjectV2DraftIssueItem: { item: { id: string } } };
  });
}

/**
 * Get repository ID from owner and name
 */
async function getRepositoryId(repoOwner: string, repoName: string): Promise<string> {
  const query = `
    query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { id }
    }
  `;
  const data = await graphql(query, { owner: repoOwner, name: repoName }) as {
    repository?: { id: string };
  };
  return data.repository?.id || '';
}

/**
 * Add an existing issue to a project
 */
export async function addIssueToProject(options: AddIssueToProjectOptions): Promise<string> {
  return withRetry(async () => {
    const { projectId, issueUrl } = options;

    // `addProjectV2ItemById` needs the node ID (I_kw...), never a browser URL.
    let contentId = issueUrl;
    const m = String(issueUrl).match(/https?:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/);
    if (m) {
      const { data } = await (await import('./client.js')).createRestClient().rest.issues.get({
        owner: m[1], repo: m[2], issue_number: parseInt(m[3], 10),
      });
      contentId = (data as any).node_id || contentId;
    }

    const mutation = `
      mutation($projectId: ID!, $contentId: ID!) {
        addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
          item { id }
        }
      }
    `;

    const data = await graphql(mutation, { projectId, contentId }) as {
      addProjectV2ItemById: { item: { id: string } };
    };
    return data.addProjectV2ItemById.item.id;
  });
}

/**
 * Get project ID from project number
 */
export async function getProjectId(projectNumber: number): Promise<string> {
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
export async function findItemByTitlePrefix(projectId: string, prefix: string): Promise<ProjectItem | null> {
  const items = await listItems(projectId);
  return items.find(item => item.title.startsWith(prefix)) || null;
}

/**
 * Get field ID by name
 */
export async function getFieldId(projectId: string, fieldName: string): Promise<string | null> {
  const fields = await listFields(projectId);
  const field = fields.find(f => f.name === fieldName);
  return field?.id || null;
}

/**
 * Get single select option ID by name
 */
export async function getOptionId(projectId: string, fieldName: string, optionName: string): Promise<string | null> {
  const fields = await listFields(projectId);
  const field = fields.find(f => f.name === fieldName);
  if (!field || !field.options) return null;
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
  }
`;

/**
 * GitHub's ProjectV2ViewLayout enum uses *_LAYOUT values (BOARD_LAYOUT, ...)
 * — normalize both the legacy 'BOARD' style and the new style to it.
 */
function toViewLayout(layout: string): string {
  return /_LAYOUT$/.test(layout) ? layout : `${layout}_LAYOUT`;
}

/**
 * List all views in a project
 */
export async function listViews(projectId: string): Promise<ProjectView[]> {
  return withRetry(async () => {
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

    const data = await graphql(query, { projectId }) as {
      node?: { views?: { nodes: ProjectView[] } };
    };
    return data.node?.views?.nodes || [];
  });
}

/**
 * Create a new view in a project
 */
export async function createView(options: CreateViewOptions): Promise<ProjectView> {
  return withRetry(async () => {
    const { projectId, name, layout } = options;

    const mutation = `
      mutation($projectId: ID!, $name: String!, $layout: ProjectV2ViewLayout!) {
        createProjectV2View(input: { projectId: $projectId, name: $name, layout: $layout }) {
          projectV2View {
            ...ProjectViewFields
          }
        }
      }
      ${VIEW_FRAGMENT}
    `;

    const data = await graphql(mutation, { projectId, name, layout: toViewLayout(layout) }) as {
      createProjectV2View: { projectV2View: ProjectView };
    };
    return data.createProjectV2View.projectV2View;
  });
}

/**
 * Update a view (name and/or layout)
 */
export async function updateView(options: UpdateViewOptions): Promise<ProjectView> {
  return withRetry(async () => {
    const { projectId, viewId, name, layout } = options;

    const mutation = `
      mutation($projectId: ID!, $viewId: ID!, $name: String, $layout: ProjectV2ViewLayout) {
        updateProjectV2View(input: { projectId: $projectId, viewId: $viewId, name: $name, layout: $layout }) {
          projectV2View {
            ...ProjectViewFields
          }
        }
      }
      ${VIEW_FRAGMENT}
    `;

    const data = await graphql(mutation, {
      projectId,
      viewId,
      name,
      layout: layout === undefined || layout === null ? undefined : toViewLayout(layout),
    }) as {
      updateProjectV2View: { projectV2View: ProjectView };
    };
    return data.updateProjectV2View.projectV2View;
  });
}

/**
 * Reorder views in a project
 */
export async function reorderViews(options: ReorderViewsOptions): Promise<void> {
  // GitHub removed the `reorderProjectV2Views` mutation from the Projects v2
  // schema and neither createProjectV2View nor updateProjectV2View accepts a
  // position — view ordering can no longer be set via the API. Degrade
  // gracefully instead of failing the whole setup.
  void options;
  console.warn('[GitHub API] WARNING: view reordering is not supported by the GitHub API anymore (reorderProjectV2Views removed) — keeping current order.');
}

/**
 * Find view by name
 */
export async function findViewByName(projectId: string, name: string): Promise<ProjectView | null> {
  const views = await listViews(projectId);
  return views.find(v => v.name === name) || null;
}

/**
 * Ensure a view exists with given name and layout (create if not found)
 */
export async function ensureView(
  projectId: string,
  name: string,
  layout: 'BOARD' | 'TABLE' | 'ROADMAP'
): Promise<ProjectView> {
  const existing = await findViewByName(projectId, name);
  if (existing) {
    // Update layout if different (GitHub returns *_LAYOUT values)
    if (toViewLayout(existing.layout) !== toViewLayout(layout)) {
      console.log(`[GitHub API] Updating view "${name}" layout to ${layout}...`);
      return updateView({ projectId, viewId: existing.id, layout });
    }
    return existing;
  }
  console.log(`[GitHub API] Creating view "${name}" (${layout})...`);
  return createView({ projectId, name, layout });
}

/**
 * Delete a view from a project.
 * There is no reorder/move mutation in the Projects v2 GraphQL schema, so
 * deleting the views that precede the wanted one is the only API-legal way to
 * make it the leftmost view. A project must keep at least one view.
 */
export async function deleteView(viewId: string): Promise<void> {
  return withRetry(async () => {
    const mutation = `
      mutation($viewId: ID!) {
        deleteProjectV2View(input: { viewId: $viewId }) {
          clientMutationId
        }
      }
    `;
    await graphql(mutation, { viewId });
  });
}

/**
 * Ensure a view exists AND is at first position (move to front if needed)
 */
export async function ensureViewFirst(
  projectId: string,
  name: string,
  layout: 'BOARD' | 'TABLE' | 'ROADMAP'
): Promise<ProjectView> {
  const view = await ensureView(projectId, name, layout);

  // GitHub has no move/reorder mutation: createProjectV2View and
  // updateProjectV2View take no position, and reorderProjectV2Views was
  // removed. Views are ordered by their creation `number`, so the only
  // API-legal way to make `name` the leftmost view is to delete the views
  // that were created before it (e.g. the auto-created "View 1").
  const views = (await listViews(projectId)).slice().sort((a, b) => a.number - b.number);
  const index = views.findIndex((v) => v.id === view.id);
  if (index <= 0) {
    return view;
  }

  const earlier = views.slice(0, index);
  console.log(
    `[GitHub API] Moving view "${name}" to first position (no reorder API; removing ${earlier.length} earlier view(s): ${earlier.map((v) => v.name).join(', ')})...`
  );
  for (const candidate of earlier) {
    try {
      await deleteView(candidate.id);
      console.log(`[GitHub API] Deleted earlier view "${candidate.name}" (#${candidate.number}).`);
    } catch (error) {
      console.warn(
        `[GitHub API] WARNING: could not delete earlier view "${candidate.name}" (#${candidate.number}); ` +
          `"${name}" may not be leftmost: ${formatError(error)}`
      );
    }
  }
  return view;
}

/**
 * REPOSITORY-PROJECT LINKING
 */

/**
 * Link a repository to a project (add to repo's projects tab)
 */
export async function linkRepositoryToProject(options: LinkRepositoryToProjectOptions): Promise<void> {
  return withRetry(async () => {
    // GitHub replaced `addProjectV2Repository` with `linkProjectV2ToRepository`
    // (which no longer takes a viewId).
    const { projectId, repositoryId } = options;

    const mutation = `
      mutation($projectId: ID!, $repositoryId: ID!) {
        linkProjectV2ToRepository(input: { projectId: $projectId, repositoryId: $repositoryId }) {
          repository { id }
        }
      }
    `;

    await graphql(mutation, { projectId, repositoryId });
  });
}

/**
 * Get repository ID from owner and name
 */
export async function getRepositoryIdByOwnerAndName(repoOwner: string, repoName: string): Promise<string> {
  const query = `
    query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { id }
    }
  `;
  const data = await graphql(query, { owner: repoOwner, name: repoName }) as {
    repository?: { id: string };
  };
  return data.repository?.id || '';
}

/**
 * Ensure repository is linked to project with specific view
 */
export async function ensureRepositoryLinkedToProject(
  projectId: string,
  repoOwner: string,
  repoName: string,
  viewId?: string
): Promise<void> {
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
    isEnabled
  }
`;

/**
 * Resolve the owner node ID via the repository (works for users and orgs
 * without requiring the `read:org` scope).
 */
async function getRepositoryOwnerId(repoOwner: string, repoName: string): Promise<string> {
  return withRetry(async () => {
    const query = `
      query($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) { owner { id } }
      }
    `;
    const data = await graphql(query, { owner: repoOwner, name: repoName }) as {
      repository?: { owner?: { id: string } };
    };
    const id = data.repository?.owner?.id;
    if (!id) throw new Error(`owner of ${repoOwner}/${repoName} not found`);
    return id;
  });
}

/**
 * List issue types available to a repository (owner/org level).
 */
export async function listIssueTypes(repoOwner: string, repoName: string): Promise<IssueType[]> {
  return withRetry(async () => {
    const query = `
      query($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          issueTypes(first: 50) {
            nodes {
              ...IssueTypeFields
            }
          }
        }
      }
      ${ISSUE_TYPE_FRAGMENT}
    `;

    const data = await graphql(query, { owner: repoOwner, name: repoName }) as {
      repository?: { issueTypes?: { nodes: IssueType[] } };
    };
    return data.repository?.issueTypes?.nodes || [];
  });
}

/**
 * Create an issue type at the owner/org level.
 * `ownerId` is the owner's GraphQL node ID (user or organization).
 */
export async function createIssueType(options: CreateIssueTypeOptions): Promise<IssueType> {
  return withRetry(async () => {
    const { ownerId, name, description, color = 'GREEN', isEnabled = true } = options;

    const mutation = `
      mutation($ownerId: ID!, $name: String!, $description: String, $color: IssueTypeColor, $isEnabled: Boolean!) {
        createIssueType(input: { ownerId: $ownerId, name: $name, description: $description, color: $color, isEnabled: $isEnabled }) {
          issueType {
            ...IssueTypeFields
          }
        }
      }
      ${ISSUE_TYPE_FRAGMENT}
    `;

    const data = await graphql(mutation, { ownerId, name, description, color, isEnabled }) as {
      createIssueType: { issueType: IssueType };
    };
    return data.createIssueType.issueType;
  });
}

/**
 * Find an issue type by name in the repository's owner.
 */
export async function findIssueTypeByName(repoOwner: string, repoName: string, name: string): Promise<IssueType | null> {
  const types = await listIssueTypes(repoOwner, repoName);
  return types.find(t => t.name === name) || null;
}

/**
 * Native issue types/fields are an owner/org-level feature and need a PAT
 * with the `user` scope (personal) or `admin:org` (organization). The normal
 * run PAT has only `repo` + `project`, so we degrade gracefully to the
 * `test` label instead of failing the whole run.
 */
let nativeIssueTypesUnavailable: string | null = null;
let nativeIssueFieldsUnavailable: string | null = null;

/**
 * Ensure an issue type exists at the owner/org level (create if missing).
 * Returns null when the token/plan cannot create issue types.
 *
 * An existing type (e.g. the built-in "Task") is still returned after a
 * failed creation attempt: listing types needs only `repo` scope, so the
 * fallback type stays usable.
 */
export async function ensureIssueType(
  repoOwner: string,
  repoName: string,
  name: string,
  description?: string,
  color?: string
): Promise<IssueType | null> {
  try {
    const existing = await findIssueTypeByName(repoOwner, repoName, name);
    if (existing) return existing;
    if (nativeIssueTypesUnavailable) return null;
    const ownerId = await getRepositoryOwnerId(repoOwner, repoName);
    console.log(`[GitHub API] Creating issue type "${name}"...`);
    return await createIssueType({ ownerId, name, description, color });
  } catch (error) {
    nativeIssueTypesUnavailable = formatError(error);
    console.warn(
      `[GitHub API] WARNING: cannot create issue type "${name}" (${nativeIssueTypesUnavailable}). ` +
        `Existing types (e.g. "Task") are still used; add PAT scope "user" (or "admin:org") to create it.`
    );
    return null;
  }
}

/**
 * Assign an issue type to an existing issue.
 * `issueNodeId` is the issue's GraphQL node ID (REST `node_id`).
 */
export async function setIssueType(issueNodeId: string, issueTypeId: string): Promise<void> {
  return withRetry(async () => {
    const mutation = `
      mutation($issueId: ID!, $issueTypeId: ID!) {
        updateIssueIssueType(input: { issueId: $issueId, issueTypeId: $issueTypeId }) {
          issue { id issueType { id name } }
        }
      }
    `;
    await graphql(mutation, { issueId: issueNodeId, issueTypeId });
  });
}

/**
 * Create an owner-level issue field (the real GitHub "issue fields" API —
 * issue types cannot own project-style fields).
 */
export async function createCustomField(options: CreateCustomFieldOptions): Promise<CustomField> {
  return withRetry(async () => {
    const { ownerId, name, dataType, singleSelectOptions, visibility = 'ALL' } = options;

    const mutation = `
      mutation($ownerId: ID!, $name: String!, $dataType: IssueFieldDataType!, $options: [IssueFieldSingleSelectOptionInput!], $visibility: IssueFieldVisibility) {
        createIssueField(input: { ownerId: $ownerId, name: $name, dataType: $dataType, options: $options, visibility: $visibility }) {
          issueField {
            __typename
            ... on IssueFieldSingleSelect {
              id
              name
              dataType
              options { id name }
            }
            ... on IssueFieldText {
              id
              name
              dataType
            }
            ... on IssueFieldNumber {
              id
              name
              dataType
            }
            ... on IssueFieldDate {
              id
              name
              dataType
            }
            ... on IssueFieldMultiSelect {
              id
              name
              dataType
              options { id name }
            }
          }
        }
      }
    `;

    const variables: any = { ownerId, name, dataType, visibility };
    if (dataType === 'SINGLE_SELECT' && singleSelectOptions) {
      variables.options = singleSelectOptions.map((opt) => ({ name: opt }));
    }

    const data = await graphql(mutation, variables) as {
      createIssueField: { issueField: CustomField };
    };
    return data.createIssueField.issueField;
  });
}

/**
 * List owner-level issue fields available to a repository.
 */
export async function listCustomFields(repoOwner: string, repoName: string): Promise<CustomField[]> {
  return withRetry(async () => {
    const query = `
      query($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          issueFields(first: 50) {
            nodes {
              __typename
              ... on IssueFieldSingleSelect {
                id
                name
                dataType
                options { id name }
              }
              ... on IssueFieldText {
                id
                name
                dataType
              }
              ... on IssueFieldNumber {
                id
                name
                dataType
              }
              ... on IssueFieldDate {
                id
                name
                dataType
              }
              ... on IssueFieldMultiSelect {
                id
                name
                dataType
                options { id name }
              }
            }
          }
        }
      }
    `;

    const data = await graphql(query, { owner: repoOwner, name: repoName }) as {
      repository?: { issueFields?: { nodes: CustomField[] } };
    };
    return data.repository?.issueFields?.nodes || [];
  });
}

/**
 * Ensure an owner-level issue field exists (create if missing).
 * Returns null when the token/plan cannot manage issue fields.
 */
export async function ensureCustomField(
  repoOwner: string,
  repoName: string,
  name: string,
  dataType: string,
  singleSelectOptions?: string[]
): Promise<CustomField | null> {
  try {
    const fields = await listCustomFields(repoOwner, repoName);
    const existing = fields.find(f => f.name === name);
    if (existing) return existing;
    if (nativeIssueFieldsUnavailable) return null;
    const ownerId = await getRepositoryOwnerId(repoOwner, repoName);
    console.log(`[GitHub API] Creating issue field "${name}" (${dataType})...`);
    return await createCustomField({ ownerId, name, dataType, singleSelectOptions });
  } catch (error) {
    nativeIssueFieldsUnavailable = formatError(error);
    console.warn(
      `[GitHub API] WARNING: native issue fields unavailable (${nativeIssueFieldsUnavailable}). ` +
        `Skipping issue field "${name}" (add PAT scope "user" or "admin:org" to enable it).`
    );
    return null;
  }
}

/**
 * COMPOSITE: Full project setup with board view, repo linking, and Test issue type
 */
export interface ProjectSetupOptions {
  projectTitle: string;
  repoOwner: string;
  repoName: string;
  boardViewName?: string; // default: "board"
}

export interface ProjectSetupResult {
  project: ProjectV2;
  boardView: ProjectView;
  /** null when the token/plan cannot manage native issue types. */
  testIssueType: IssueType | null;
  /** null when the token/plan cannot manage native issue fields. */
  statusField: CustomField | null;
}

export async function setupProjectWithBoardViewAndTestType(options: ProjectSetupOptions): Promise<ProjectSetupResult> {
  const {
    projectTitle,
    repoOwner,
    repoName,
    boardViewName = 'board',
  } = options;

  // 1. Ensure project exists
  const project = await ensureProjectExists(projectTitle);
  
  // 2. Ensure board view exists and is first
  const boardView = await ensureViewFirst(project.id, boardViewName, 'BOARD');
  
  // 3. Link repository to project with the board view
  await ensureRepositoryLinkedToProject(project.id, repoOwner, repoName, boardView.id);
  
  // 4. Create Test issue type (owner/org level — the real GitHub issue-types API)
  const testIssueType = await ensureIssueType(
    repoOwner,
    repoName,
    'Test',
    'Test case execution results',
    'GREEN'
  );

  // 5. Create Status issue field with PASS, FAIL, BLOCKED, SKIPPED
  const statusField = await ensureCustomField(
    repoOwner,
    repoName,
    'Status',
    'SINGLE_SELECT',
    ['PASS', 'FAIL', 'BLOCKED', 'SKIPPED']
  );
  
  console.log(`[GitHub API] Project setup complete: ${projectTitle}`);
  console.log(`  - Board view: ${boardView.name} (${boardView.layout}) at position 1`);
  console.log(`  - Repository linked: ${repoOwner}/${repoName}`);
  console.log(`  - Test issue type: ${testIssueType ? testIssueType.name : 'FALLBACK (test label — PAT needs user/admin:org scope)'}`);
  console.log(`  - Status field: ${statusField ? `${statusField.name} with options: PASS, FAIL, BLOCKED, SKIPPED` : 'skipped (PAT needs user/admin:org scope)'}`);
  
  return {
    project,
    boardView,
    testIssueType,
    statusField,
  };
}