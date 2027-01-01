import { defineConfig } from "@playwright/test";

const browser = process.env.PW_ENGINE;
const browserName = browser === "firefox" || browser === "webkit" ? browser : "chromium";
const baseURL = "http://127.0.0.1:3117";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL, browserName,
    channel: browserName === "chromium" && process.platform === "win32" ? "chrome" : undefined,
    screenshot: "only-on-failure",
    viewport: {width: 1280, height: 800}
  },
  webServer: {
    command: "node scripts/local.mjs",
    env: { PORT: "3117" },
    url: baseURL
  }
});
