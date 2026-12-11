export * from './types.js';
export * from './client.js';
export * from './repos.js';
export * from './projects.js';
export * from './issues.js';
export * from './auth.js';
export * from './publisher.js';
export * from './phase.js';
export * from './costs.js';
import { withRetry, formatError } from './client.js';
export declare function createClients(): {
    rest: import("@octokit/core").Octokit & {
        paginate: import("@octokit/plugin-paginate-rest").PaginateInterface;
    } & import("@octokit/plugin-rest-endpoint-methods/dist-types/generated/method-types.js").RestEndpointMethods & import("@octokit/plugin-rest-endpoint-methods").Api;
    graphql: import("@octokit/graphql/dist-types/types.js").graphql;
    owner: string;
    withRetry: typeof withRetry;
    formatError: typeof formatError;
};
//# sourceMappingURL=index.d.ts.map