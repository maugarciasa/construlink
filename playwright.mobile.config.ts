import { defineConfig, devices } from "@playwright/test";
import config from "./playwright.config";

const webkit = process.env.CONSTRULINK_MOBILE_ENGINE === "webkit";

export default defineConfig({
  ...config,
  projects: webkit ? [{
    name: "mobile-webkit",
    use: { ...devices["iPhone 13"], browserName: "webkit" },
    testMatch: /mobile-(complete|regressions|navigation)\.spec\.ts/,
    grep: /rotas públicas|regressões mobile|navegação mobile com uma mão/,
  }] : [{ name: "mobile-complete", use: { ...devices["Pixel 7"] } }],
});
