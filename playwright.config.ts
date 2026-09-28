import { defineConfig, devices } from "@playwright/test";

const validConfiguration = process.env.MINHA_OBRA_E2E_CONFIG === "valid";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: "http://127.0.0.1:3000",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1",
    url: "http://127.0.0.1:3000",
    env: {
      NEXT_PUBLIC_SUPABASE_URL: validConfiguration ? "http://127.0.0.1:54321" : "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: validConfiguration
        ? "sb_publishable_e2e_fixture"
        : "",
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
