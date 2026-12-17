import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const isCapture = process.env.E2E_CAPTURE === "1";

if (isCapture) {
  for (const file of ["../.env", ".env.local"].filter((path) => existsSync(path))) {
    process.loadEnvFile(file);
  }
}

const PORT = isCapture ? 5192 : 5191;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Replay builds the app against a host that does not exist, so a request the specs forgot to mock can never reach the hosted project.
const REPLAY_ENV = { VITE_SUPABASE_URL: "https://e2e.supabase.test", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e" };

export default defineConfig({
  testDir: "src/tests/e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: "../.jeash/pw-results",
  workers: 1,
  retries: 0,
  timeout: isCapture ? 120_000 : 30_000,
  expect: { timeout: isCapture ? 30_000 : 5_000 },
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: process.env.JEASH_QA_BASE_URL ?? BASE_URL,
    testIdAttribute: "data-qa",
    viewport: { width: 1200, height: 936 },
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort --host 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: true,
    env: { BROWSER: "none", ...(isCapture ? {} : REPLAY_ENV) },
  },
});
