"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildToolRegistry = buildToolRegistry;
function buildToolRegistry(tools) {
    const registry = {};
    for (const tool of tools) {
        registry[tool.name] = tool;
    }
    return registry;
}
//# sourceMappingURL=types.js.map