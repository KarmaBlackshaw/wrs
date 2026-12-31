import { inject, test } from "vitest";
import { createPool } from "../../db/createPool.ts";

test("a connection dropped between two statements of a transaction fails the next one, not the process", async ({ expect, onTestFinished }) => {
  const pool = createPool(inject("nodeUrl"));
  const admin = createPool(inject("nodeUrl"));

  onTestFinished(async () => {
    await pool.end();
    await admin.end();
  });

  const client = await pool.connect();
  const ended = Promise.withResolvers<void>();
  client.on("end", ended.resolve);
  await client.query("begin");
  const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");

  await admin.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
  await ended.promise;
  const commit = client.query("commit");

  await expect(commit).rejects.toThrow();
  client.release();
  const { rows: after } = await pool.query("select 1 as one");
  expect(after).toEqual([{ one: 1 }]);
});
