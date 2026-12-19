import { defineConfig, devices } from "@playwright/test";

// Browser tests against the whole store: storefront, API and admin together.
// Locally they reuse `npm run dev` when it is already running; otherwise (and in CI) they start it.
// They place real orders in that database with the sandbox payment provider, under
// "E2E" customer names and @velours.test addresses.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3050";

export default defineConfig({
  testDir: "tests/e2e",
  // One worker: the storefront and the local database are shared, and orders take kitchen capacity.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // The first visit to each page compiles it in development mode.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL,
    // The installed Google Chrome, so nothing extra has to be downloaded.
    channel: "chrome",
    locale: "en-GB",
    timezoneId: "Asia/Jerusalem",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node scripts/dev.mjs",
        // Answers only when both the storefront and the API behind it are up.
        url: `${baseURL}/api/v1/products?pageSize=1`,
        reuseExistingServer: !process.env.CI,
        timeout: 600_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
