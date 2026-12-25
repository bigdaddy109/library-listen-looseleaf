import { defineConfig, devices } from "@playwright/test";

/** Runs against the production build (`GITHUB_PAGES=true npm run build` first), with a stand-in for Google. */
export default defineConfig({
  testDir: "e2e/signin",
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: "http://127.0.0.1:4175", trace: "retain-on-failure" },
  webServer: {
    command: "node e2e/signin/server.mjs",
    url: "http://127.0.0.1:4175/library-listen-looseleaf/",
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "iphone-webkit", use: { ...devices["iPhone 15"] } },
    { name: "ipad-webkit", use: { ...devices["iPad Pro 11"] } },
  ],
});
