import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against a live stack (app + worker + Postgres + Redis + S3).
 * Start it with `npm run build && npm start` and `npm run worker`, then `npm run test:e2e`.
 * Set E2E_BASE_URL to target another deployment.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /(mobile|zz-shots)\.spec/ },
  ],
});
