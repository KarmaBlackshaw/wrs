import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { createDb, type TDatabase } from "../../../db/createDb.ts";
import { defineRpc } from "../../../rpc/defineRpc.ts";
import type { TRpcRegistry } from "../../../rpc/index.ts";
import { rpcRoutes } from "../../../routes/rpc.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";

const TOY_REGISTRY: TRpcRegistry = {
  create_supplier: defineRpc(
    { args: z.strictObject({ id: z.uuid(), shouldThrow: z.boolean() }), result: z.null() },
    {
      access: { kind: "signedIn", reason: "A test entry." },
      handle: async ({ trx }, { id, shouldThrow }) => {
        await trx.insertInto("suppliers").values({ id, created_at: "2026-01-01T00:00:00Z", name: "Toy supplier" }).execute();

        if (shouldThrow) {
          throw new Error("The toy handler failed.");
        }

        return null;
      },
    }
  ),
};

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;
let cookies: Record<string, string>;

beforeAll(async () => {
  seeded = await openSeededApp();
  db = seeded.db;
  seeded.app.register(rpcRoutes, { prefix: "/test", db: createDb(seeded.pool), registry: TOY_REGISTRY });
  cookies = await logInCookies({ app: seeded.app, username: "cashier" });
});

afterAll(async () => {
  await seeded.close();
});

describe("a handler's transaction", () => {
  test.each([
    { outcome: "undoes the row when the handler throws", id: "7c2b9a10-91d4-4f37-8a53-1f6c5d0e2a01", shouldThrow: true, statusCode: 500, rowCount: 0 },
    { outcome: "keeps the row when the handler returns", id: "7c2b9a10-91d4-4f37-8a53-1f6c5d0e2a02", shouldThrow: false, statusCode: 200, rowCount: 1 },
  ])("$outcome", async ({ id, shouldThrow, statusCode, rowCount }) => {
    const response = await seeded.app.inject({ method: "POST", url: "/test/create_supplier", payload: { id, shouldThrow }, cookies });

    const rows = await db.selectFrom("suppliers").select("id").where("id", "=", id).execute();
    expect(response.statusCode).toBe(statusCode);
    expect(rows).toHaveLength(rowCount);
  });
});
