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

    const data = await graphql(query, { projectId }) as {
      node?: { items?: { nodes: any[] } };
    };
    return (data.node?.items?.nodes || []).map(normalizeItem);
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