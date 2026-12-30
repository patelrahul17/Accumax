"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runWithAuditContext = runWithAuditContext;
exports.getAuditContext = getAuditContext;
const node_async_hooks_1 = require("node:async_hooks");
const storage = new node_async_hooks_1.AsyncLocalStorage();
function runWithAuditContext(ctx, fn) {
    return storage.run(ctx, fn);
}
function getAuditContext() {
    return storage.getStore();
}
module.exports = { runWithAuditContext, getAuditContext };
module.exports.runWithAuditContext = runWithAuditContext;
module.exports.getAuditContext = getAuditContext;
//# sourceMappingURL=auditContext.js.map