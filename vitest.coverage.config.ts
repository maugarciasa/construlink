import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// Unit + integration against the local Supabase: the services are exercised by the real database,
// so the floors below are measured on both suites together (`npm run test:coverage:all`).
export default mergeConfig(base, defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    coverage: {
      // measured 2026-10-12: statements 79.9, branches 75.2, functions 86.1, lines 85.0
      thresholds: {
        statements: 75, branches: 70, functions: 80, lines: 80,
        "src/modules/**/service.ts": { statements: 60 },
      },
    },
  },
}));
