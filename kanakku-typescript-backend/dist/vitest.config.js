"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("vitest/config");
exports.default = (0, config_1.defineConfig)({
    test: {
        environment: 'node',
        globals: false,
        clearMocks: true,
        include: ['tests/**/*.test.ts', 'lib/**/*.spec.ts', 'controllers/**/*.spec.ts', 'prisma/**/*.spec.ts'],
        setupFiles: ['./tests/setup-tsnode.ts'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'lcov'],
            exclude: ['node_modules/', 'dist/', 'coverage/', 'tests/'],
        },
        testTimeout: 10_000,
    },
});
//# sourceMappingURL=vitest.config.js.map