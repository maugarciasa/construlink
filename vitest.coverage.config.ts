import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// Unit + integration against the local Supabase: the services are exercised by the real database,
// so the floors below are measured on both suites together (`npm run test:coverage:all`).
export default mergeConfig(base, defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    coverage: {
      // measured 2026-10-12 (unit + integration): statements 82.5, branches 76.7, functions 90.0, lines 87.4;
      // every service.ts is at 78% or more. The floors sit a few points below so a real drop fails the gate.
      thresholds: {
        statements: 80, branches: 74, functions: 87, lines: 84,
        "src/modules/**/service.ts": { statements: 75, perFile: true },
      },
    },
  },
}));
