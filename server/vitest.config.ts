import { defineConfig } from "vitest/config";

const DB_TEST_TIMEOUT_MS = 60_000;
const DB_HOOK_TIMEOUT_MS = 180_000;

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["src/tests/unit/**/*.test.ts"] } },
      {
        test: {
          name: "db",
          include: ["src/tests/db/**/*.test.ts", "src/tests/parity/**/*.test.ts"],
          env: { TZ: "UTC" },
          globalSetup: ["src/tests/db/setup.ts", "src/tests/parity/rig/globalSetup.ts"],
          setupFiles: ["src/tests/db/dropOwnDatabases.ts"],
          testTimeout: DB_TEST_TIMEOUT_MS,
          hookTimeout: DB_HOOK_TIMEOUT_MS,
        },
      },
    ],
  },
});
