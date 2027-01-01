import { describe, expect, onTestFinished, test } from "vitest";
import { buildApp } from "../../../app.ts";
import { createPool } from "../../../db/createPool.ts";
import { UNREACHABLE_DATABASE_URL } from "../support/unreachableDatabaseUrl.ts";
import { UNUSED_FILES_DIR } from "../support/unusedFilesDir.ts";

const ID = "00000000-0000-4000-8000-0000000f0001";

const UNAUTHORIZED = { code: "unauthorized", message: "Your session has expired. Log in again." };

const UNSUPPORTED = { code: "validation", message: "This content type is not supported." };

const FILE_HEADERS = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'none'" };

const startApp = () => {
  const app = buildApp({ pool: createPool(UNREACHABLE_DATABASE_URL), filesDir: UNUSED_FILES_DIR });
  onTestFinished(() => app.close());

  return app;
};

describe("/api/files/:id", () => {
  test.each([
    { method: "GET", headers: {}, payload: undefined },
    { method: "POST", headers: { "content-type": "image/png" }, payload: "abc" },
    { method: "DELETE", headers: {}, payload: undefined },
  ] as const)("$method answers 401 for the literal :id, a bad id and a good id", async ({ method, headers, payload }) => {
    const app = startApp();

    for (const url of ["/api/files/:id", "/api/files/..%2F..%2Fetc", "/api/files/not-a-uuid", `/api/files/${ID}`]) {
      const response = await app.inject({ method, url, headers, payload });

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual(UNAUTHORIZED);
    }
  });

  test.each([
    "multipart/form-data; boundary=x",
    "application/x-www-form-urlencoded",
    "text/plain",
    "application/json",
    "image/svg+xml",
    "text/html",
    "image/gif",
  ])("POST answers 415 for %s", async (contentType) => {
    const app = startApp();

    const response = await app.inject({ method: "POST", url: `/api/files/${ID}`, headers: { "content-type": contentType }, payload: "abc" });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toEqual(UNSUPPORTED);
  });

  test("POST with a body and no content type answers 415", async () => {
    const app = startApp();

    const response = await app.inject({ method: "POST", url: `/api/files/${ID}`, payload: "abc" });

    expect(response.statusCode).toBe(415);
    expect(response.json()).toEqual(UNSUPPORTED);
  });

  test("POST with a charset parameter on a file type reaches the session check", async () => {
    const app = startApp();

    const response = await app.inject({ method: "POST", url: `/api/files/${ID}`, headers: { "content-type": "image/png; charset=x" }, payload: "abc" });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual(UNAUTHORIZED);
  });

  test("nosniff and the content security policy are set on an error answer", async () => {
    const app = startApp();

    const refused = await app.inject({ url: `/api/files/${ID}` });
    const unsupported = await app.inject({ method: "POST", url: `/api/files/${ID}`, headers: { "content-type": "text/plain" }, payload: "abc" });

    expect(refused.statusCode).toBe(401);
    expect(refused.headers).toMatchObject(FILE_HEADERS);
    expect(unsupported.statusCode).toBe(415);
    expect(unsupported.headers).toMatchObject(FILE_HEADERS);
  });

  test("HEAD /api/files/:id answers 404", async () => {
    const app = startApp();

    const response = await app.inject({ method: "HEAD", url: `/api/files/${ID}` });

    expect(response.statusCode).toBe(404);
  });

  test("the other routes keep their content types", async () => {
    const app = startApp();

    const rpc = await app.inject({ method: "POST", url: "/api/rpc/get_me", headers: { "content-type": "application/json" }, payload: "{}" });
    const login = await app.inject({ method: "POST", url: "/api/auth/login", headers: { "content-type": "application/json" }, payload: "{" });

    expect(rpc.statusCode).toBe(401);
    expect(login.statusCode).toBe(400);
  });
});
