import { defineConfig } from "@playwright/test";
import performance from "./playwright.performance.config";

// Separate from the five-test navigation gate and its fixed acceptance list.
export default defineConfig({
  ...performance,
  testMatch: /summary-benchmark\.spec\.ts/,
});
