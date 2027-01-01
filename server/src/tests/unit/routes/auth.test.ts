import { describe, expect, onTestFinished, test } from "vitest";
import { buildApp } from "../../../app.ts";
import { createPool } from "../../../db/createPool.ts";
import { UNREACHABLE_DATABASE_URL } from "../support/unreachableDatabaseUrl.ts";
import { UNUSED_FILES_DIR } from "../support/unusedFilesDir.ts";

describe("POST /api/auth/login", () => {
  test("refuses a name with a NUL character before it asks the database", async () => {
    const app = buildApp({ pool: createPool(UNREACHABLE_DATABASE_URL), filesDir: UNUSED_FILES_DIR });
    onTestFinished(() => app.close());

    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { username: "own\u0000er", password: "wrs12345" } });

    expect(login.statusCode).toBe(400);
    expect(login.json()).toEqual({ code: "validation", message: "The request is invalid." });
  });
});
