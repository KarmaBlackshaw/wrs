import { sql } from "kysely";
import { inject, test, vi } from "vitest";
import { findFreePort } from "../unit/support/findFreePort.ts";
import { startServer } from "../unit/support/startServer.ts";
import { waitForListening } from "../unit/support/waitForListening.ts";
import { createPlainDatabase } from "./support/createPlainDatabase.ts";
import { openDb } from "./support/openDb.ts";
import { startDbProxy } from "./support/startDbProxy.ts";
import { toDatabaseName } from "./support/toDatabaseName.ts";

const RECOVERY_WAIT = { interval: 100, timeout: 10_000 };

test("the server answers health again after its connections are killed, and exits 0 on SIGTERM", async ({ expect, onTestFinished }) => {
  const url = await createPlainDatabase(inject("nodeUrl"));
  const admin = openDb(inject("nodeUrl"));
  onTestFinished(() => admin.destroy());
  const port = await findFreePort();
  const server = startServer({ port: String(port), databaseUrl: url, onTestFinished });
  await waitForListening(server);
  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  const first = await fetch(healthUrl);

  const { rows: killed } = await sql<{ isKilled: boolean }>`
    select pg_terminate_backend(pid) as "isKilled" from pg_stat_activity where datname = ${toDatabaseName(url)} and pid <> pg_backend_pid()
  `.execute(admin);
  await vi.waitFor(() => expect(server.output.stdout).toContain("database connection failed"), RECOVERY_WAIT);

  await vi.waitFor(async () => {
    const response = await fetch(healthUrl);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ status: "ok" });
  }, RECOVERY_WAIT);

  server.child.kill("SIGTERM");
  const [code] = await server.closed;

  expect(first.status).toBe(200);
  expect(killed).toContainEqual({ isKilled: true });
  expect(code).toBe(0);
});

test("the server survives a connection cut while a health check is in flight", async ({ expect, onTestFinished }) => {
  const url = await createPlainDatabase(inject("nodeUrl"));
  const proxy = await startDbProxy(url);
  onTestFinished(() => proxy.close());
  const port = await findFreePort();
  const server = startServer({ port: String(port), databaseUrl: proxy.url, onTestFinished });
  await waitForListening(server);
  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  const first = await fetch(healthUrl);

  const held = proxy.holdNextQuery();
  const inFlight = fetch(healthUrl);
  await held;
  proxy.cut();
  const dropped = await inFlight;
  const next = await fetch(healthUrl);
  server.child.kill("SIGTERM");
  const [code] = await server.closed;

  expect(first.status).toBe(200);
  expect(dropped.status).toBe(503);
  expect(next.status).toBe(200);
  expect(code).toBe(0);
});
