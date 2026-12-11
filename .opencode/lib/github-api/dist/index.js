"use strict";
// Main exports for GitHub API client
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createClients = createClients;
__exportStar(require("./types.js"), exports);
__exportStar(require("./client.js"), exports);
__exportStar(require("./repos.js"), exports);
__exportStar(require("./projects.js"), exports);
__exportStar(require("./issues.js"), exports);
__exportStar(require("./auth.js"), exports);
__exportStar(require("./publisher.js"), exports);
__exportStar(require("./phase.js"), exports);
__exportStar(require("./costs.js"), exports);
// Convenience function to get all clients at once
const client_js_1 = require("./client.js");
function createClients() {
    return {
        rest: (0, client_js_1.createRestClient)(),
        graphql: (0, client_js_1.createGraphQLClient)(),
        owner: (0, client_js_1.getGitHubOwner)(),
        withRetry: client_js_1.withRetry,
        formatError: client_js_1.formatError,
    };
}
//# sourceMappingURL=index.js.map