import type { ProjectV2, ProjectField, ProjectItem, CreateProjectOptions, CreateFieldOptions, CreateDraftIssueOptions, EditItemFieldOptions, ArchiveItemOptions, ConvertDraftIssueOptions, AddIssueToProjectOptions, ProjectView, CreateViewOptions, UpdateViewOptions, ReorderViewsOptions, LinkRepositoryToProjectOptions, CreateIssueTypeOptions, IssueType, CreateCustomFieldOptions, CustomField } from './types.js';
/**
 * List all projects for the owner
 */
export declare function listProjects(): Promise<ProjectV2[]>;
/**
 * Find project by exact title match
 */
export declare function findProjectByTitle(title: string): Promise<ProjectV2 | null>;
/**
 * Create a new project
 */
export declare function createProject(options: CreateProjectOptions): Promise<ProjectV2>;
/**
 * Ensure project exists (create if not found)
 */
export declare function ensureProjectExists(title: string): Promise<ProjectV2>;
/**
 * List all fields in a project
 */
export declare function listFields(projectId: string): Promise<ProjectField[]>;
/**
 * Create a field in a project
 */
export declare function createField(options: CreateFieldOptions): Promise<ProjectField>;
/**
 * Ensure field exists (create if not found)
 */
export declare function ensureField(projectId: string, name: string, dataType: string, singleSelectOptions?: string[]): Promise<ProjectField>;
/**
 * List all items in a project
 */
export declare function listItems(projectId: string): Promise<ProjectItem[]>;
/**
 * Create a draft issue in a project
 */
export declare function createDraftIssue(options: CreateDraftIssueOptions): Promise<string>;
/**
 * Update an existing draft issue (title and/or body).
 * `draftIssueId` is the DraftIssue content ID, not the project item ID.
 */
export declare function updateDraftIssue(options: {
    draftIssueId: string;
    title?: string;
    body?: string;
}): Promise<void>;
/**
 * Edit a field value on a project item
 */
export declare function editItemField(options: EditItemFieldOptions): Promise<void>;
/**
 * Archive a project item
 */
export declare function archiveItem(options: ArchiveItemOptions): Promise<void>;
/**
 * Convert a draft issue to a real issue
 */
export declare function convertDraftIssue(options: ConvertDraftIssueOptions): Promise<void>;
/**
 * Add an existing issue to a project
 */
export declare function addIssueToProject(options: AddIssueToProjectOptions): Promise<string>;
/**
 * Get project ID from project number
 */
export declare function getProjectId(projectNumber: number): Promise<string>;
/**
 * Find item by title prefix
 */
export declare function findItemByTitlePrefix(projectId: string, prefix: string): Promise<ProjectItem | null>;
/**
 * Get field ID by name
 */
export declare function getFieldId(projectId: string, fieldName: string): Promise<string | null>;
/**
 * Get single select option ID by name
 */
export declare function getOptionId(projectId: string, fieldName: string, optionName: string): Promise<string | null>;
/**
 * List all views in a project
 */
export declare function listViews(projectId: string): Promise<ProjectView[]>;
/**
 * Create a new view in a project
 */
export declare function createView(options: CreateViewOptions): Promise<ProjectView>;
/**
 * Update a view (name and/or layout)
 */
export declare function updateView(options: UpdateViewOptions): Promise<ProjectView>;
/**
 * Reorder views in a project
 */
export declare function reorderViews(options: ReorderViewsOptions): Promise<void>;
/**
 * Find view by name
 */
export declare function findViewByName(projectId: string, name: string): Promise<ProjectView | null>;
/**
 * Ensure a view exists with given name and layout (create if not found)
 */
export declare function ensureView(projectId: string, name: string, layout: 'BOARD' | 'TABLE' | 'ROADMAP'): Promise<ProjectView>;
/**
 * Ensure a view exists AND is at first position (move to front if needed)
 */
export declare function ensureViewFirst(projectId: string, name: string, layout: 'BOARD' | 'TABLE' | 'ROADMAP'): Promise<ProjectView>;
/**
 * REPOSITORY-PROJECT LINKING
 */
/**
 * Link a repository to a project (add to repo's projects tab)
 */
export declare function linkRepositoryToProject(options: LinkRepositoryToProjectOptions): Promise<void>;
/**
 * Get repository ID from owner and name
 */
export declare function getRepositoryIdByOwnerAndName(repoOwner: string, repoName: string): Promise<string>;
/**
 * Ensure repository is linked to project with specific view
 */
export declare function ensureRepositoryLinkedToProject(projectId: string, repoOwner: string, repoName: string, viewId?: string): Promise<void>;
/**
 * List issue types in a project
 */
export declare function listIssueTypes(projectId: string): Promise<IssueType[]>;
/**
 * Create a custom issue type in a project
 */
export declare function createIssueType(options: CreateIssueTypeOptions): Promise<IssueType>;
/**
 * Find issue type by name
 */
export declare function findIssueTypeByName(projectId: string, name: string): Promise<IssueType | null>;
/**
 * Ensure issue type exists
 */
export declare function ensureIssueType(projectId: string, name: string, description?: string, color?: string, icon?: string): Promise<IssueType>;
/**
 * Create a custom field on an issue type
 */
export declare function createCustomField(options: CreateCustomFieldOptions): Promise<CustomField>;
/**
 * List custom fields for an issue type
 */
export declare function listCustomFields(projectId: string, issueTypeId: string): Promise<CustomField[]>;
/**
 * Ensure custom field exists on issue type
 */
export declare function ensureCustomField(projectId: string, issueTypeId: string, name: string, dataType: string, singleSelectOptions?: string[]): Promise<CustomField>;
/**
 * COMPOSITE: Full project setup with board view, repo linking, and Test issue type
 */
export interface ProjectSetupOptions {
    projectTitle: string;
    repoOwner: string;
    repoName: string;
    boardViewName?: string;
}
export interface ProjectSetupResult {
    project: ProjectV2;
    boardView: ProjectView;
    testIssueType: IssueType;
    statusField: CustomField;
}
export declare function setupProjectWithBoardViewAndTestType(options: ProjectSetupOptions): Promise<ProjectSetupResult>;
//# sourceMappingURL=projects.d.ts.map