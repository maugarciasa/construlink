import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

if (process.env.CONSTRULINK_E2E_CONFIG !== "valid") {
  throw new Error("Performance tests require the isolated local Supabase configuration.");
}
process.env.CONSTRULINK_E2E_PRODUCTION = "1";

export default defineConfig({
  ...base,
  testMatch: /navigation-.*\.spec\.ts/,
  // the gate validates an exact navigation test list: only the desktop project runs here
  projects: base.projects?.filter((project) => project.name === "desktop"),
  timeout: 60_000,
  use: { ...base.use, trace: "retain-on-failure" },
  webServer: {
    ...base.webServer,
    command: `${process.env.CONSTRULINK_E2E_REUSE_BUILD === "1" ? "" : "npm run build && "}node --import ./e2e/navigation-latency.mjs node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${process.env.CONSTRULINK_E2E_PORT ?? "3000"}`,
    timeout: 180_000,
  },
});
