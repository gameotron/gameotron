import type { ProjectV2, ProjectField, ProjectItem, CreateProjectOptions, CreateFieldOptions, CreateDraftIssueOptions, EditItemFieldOptions, ArchiveItemOptions, ConvertDraftIssueOptions, AddIssueToProjectOptions } from './types.js';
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
//# sourceMappingURL=projects.d.ts.map