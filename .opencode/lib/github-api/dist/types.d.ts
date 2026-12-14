export interface GitHubAuth {
    login: string;
    scopes: string[];
}
export interface Repository {
    name: string;
    full_name: string;
    owner: {
        login: string;
    };
    private: boolean;
    html_url: string;
    default_branch: string;
}
export interface FileContent {
    content: string;
    /** Raw base64 payload as returned by the API (whitespace stripped) — used
     *  for byte-exact idempotency checks of binary files. */
    base64: string;
    sha: string;
    size: number;
    encoding: string;
}
export interface CreateFileOptions {
    owner: string;
    repo: string;
    path: string;
    /** Text is encoded as UTF-8; a Buffer is committed byte-exact (binary). */
    content: string | Buffer;
    message: string;
    branch?: string;
    sha?: string;
}
export interface ProjectV2 {
    id: string;
    number: number;
    title: string;
    owner: {
        login: string;
    };
    fields: {
        nodes: ProjectField[];
    };
}
export interface ProjectField {
    id: string;
    name: string;
    dataType: string;
    options?: {
        id: string;
        name: string;
    }[];
}
export interface ProjectItem {
    id: string;
    title: string;
    content: {
        __typename: string;
        /** Content node ID (Issue id / DraftIssue id) — required for draft updates. */
        id?: string;
        number?: number;
        title?: string;
        body?: string;
        url?: string;
    };
    fieldValues: {
        nodes: {
            id: string;
            field: {
                id: string;
                name: string;
            };
            value: string | number | null;
        }[];
    };
    isArchived: boolean;
}
export interface Issue {
    number: number;
    title: string;
    body: string | null;
    state: string;
    html_url: string;
    /** GraphQL node ID — required for `updateIssueIssueType`. */
    node_id: string;
    labels: {
        name: string;
        color: string;
    }[];
}
export interface Label {
    name: string;
    color: string;
    description?: string;
}
export interface SearchRepositoriesResult {
    items: Repository[];
    total_count: number;
}
export interface GraphQLError {
    message: string;
    locations?: {
        line: number;
        column: number;
    }[];
    path?: (string | number)[];
}
export interface GitHubError extends Error {
    status?: number;
    response?: {
        data: {
            message: string;
            errors?: GraphQLError[];
        };
    };
}
export type FieldValueType = 'number' | 'text' | 'single_select' | 'date' | 'iteration';
export declare const FieldDataType: {
    readonly NUMBER: "NUMBER";
    readonly TEXT: "TEXT";
    readonly SINGLE_SELECT: "SINGLE_SELECT";
    readonly DATE: "DATE";
    readonly ITERATION: "ITERATION";
};
export interface CreateProjectOptions {
    owner: string;
    title: string;
}
export interface CreateFieldOptions {
    projectId: string;
    name: string;
    dataType: string;
    singleSelectOptions?: string[];
}
export interface CreateDraftIssueOptions {
    projectId: string;
    title: string;
    body: string;
}
export interface EditItemFieldOptions {
    projectId: string;
    itemId: string;
    fieldId: string;
    value: string | number;
    valueType: FieldValueType;
}
export interface ArchiveItemOptions {
    projectId: string;
    itemId: string;
}
export interface ConvertDraftIssueOptions {
    itemId: string;
    repoOwner: string;
    repoName: string;
}
export interface AddIssueToProjectOptions {
    projectId: string;
    issueUrl: string;
}
export interface CreateIssueOptions {
    owner: string;
    repo: string;
    title: string;
    body: string;
    labels?: string[];
}
export interface EnsureLabelOptions {
    owner: string;
    repo: string;
    name: string;
    color: string;
    description?: string;
}
export interface ProjectView {
    id: string;
    name: string;
    layout: string;
    number: number;
    visible?: boolean;
}
export interface CreateViewOptions {
    projectId: string;
    name: string;
    layout: 'BOARD' | 'TABLE' | 'ROADMAP';
}
export interface UpdateViewOptions {
    projectId: string;
    viewId: string;
    name?: string;
    layout?: 'BOARD' | 'TABLE' | 'ROADMAP';
}
export interface ReorderViewsOptions {
    projectId: string;
    viewIds: string[];
}
export interface LinkRepositoryToProjectOptions {
    projectId: string;
    repositoryId: string;
    viewId?: string;
}
export interface CreateIssueTypeOptions {
    ownerId: string;
    name: string;
    description?: string;
    /** IssueTypeColor enum: GRAY | BLUE | GREEN | YELLOW | ORANGE | RED | PINK | PURPLE */
    color?: string;
    isEnabled?: boolean;
}
export interface IssueType {
    id: string;
    name: string;
    description?: string;
    color?: string;
    isEnabled?: boolean;
}
export interface CreateCustomFieldOptions {
    ownerId: string;
    name: string;
    dataType: string;
    singleSelectOptions?: string[];
    visibility?: 'ALL' | 'RESTRICTED';
}
export interface CustomField {
    id: string;
    name: string;
    dataType: string;
    options?: {
        id: string;
        name: string;
    }[];
}
//# sourceMappingURL=types.d.ts.map