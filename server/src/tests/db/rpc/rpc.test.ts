import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createDb, type TDatabase } from "../../../db/createDb.ts";
import { defineRpc } from "../../../rpc/defineRpc.ts";
import type { TRpcRegistry } from "../../../rpc/index.ts";
import { rpcRoutes } from "../../../routes/rpc.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";

const LOCKED_SUPPLIER_ID = "5d0f0a44-4a53-4c0f-9b0e-2b6a0c1b7a01";

const READ_SUPPLIER_ID = "5d0f0a44-4a53-4c0f-9b0e-2b6a0c1b7a02";

const CREATED_AT = "2026-01-01T00:00:00Z";

const NO_ARGS = { args: z.strictObject({}), result: z.unknown() };

const ACCESS = { kind: "signedIn", reason: "A test entry." } as const;

const TOY_REGISTRY: TRpcRegistry = {
  get_me: defineRpc(NO_ARGS, { access: ACCESS, handle: () => undefined }),
  get_offline_functions: defineRpc(NO_ARGS, { access: ACCESS, handle: () => "text" }),
  list_suppliers: defineRpc(NO_ARGS, {
    access: ACCESS,
    handle: async ({ trx }) => {
      await trx.insertInto("suppliers").values({ id: READ_SUPPLIER_ID, created_at: CREATED_AT, name: "Written by a read" }).execute();
    },
  }),
  create_supplier: defineRpc(NO_ARGS, {
    access: ACCESS,
    handle: async ({ trx }) => {
      await trx.updateTable("suppliers").set({ name: "Renamed" }).where("id", "=", LOCKED_SUPPLIER_ID).execute();
    },
  }),
};

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;
let cookies: Record<string, string>;

const post = ({ url, payload = {}, workspace = "" }: { url: string; payload?: object; workspace?: string }) =>
  seeded.app.inject({ method: "POST", url, payload, cookies, headers: { "x-workspace": workspace } });

beforeAll(async () => {
  seeded = await openSeededApp();
  db = seeded.db;
  seeded.app.register(rpcRoutes, { prefix: "/toy", db: createDb(seeded.pool), registry: TOY_REGISTRY });
  await db.insertInto("suppliers").values({ id: LOCKED_SUPPLIER_ID, created_at: CREATED_AT, name: "Locked supplier" }).execute();
  cookies = await logInCookies({ app: seeded.app, username: "cashier" });
});

afterAll(async () => {
  await seeded.close();
});

describe("POST /api/rpc/:fn", () => {
  test.each(["nothing", "constructor", "__proto__"])("answers 404 for the unknown name %s", async (name) => {
    const response = await post({ url: `/api/rpc/${name}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ code: "not_found", message: "Not found." });
  });

  test("answers 501 for a function that is not ported", async () => {
    const response = await post({ url: "/api/rpc/create_supplier" });

    expect(response.statusCode).toBe(501);
    expect(response.json()).toEqual({ code: "rpc.not_ported", message: "This is not available yet." });
  });

  test("refuses a caller without the role before it reads the arguments", async () => {
    const url = "/api/rpc/get_offline_functions";
    const payload = { extra: 1 };

    const refused = await post({ url, payload });
    const accepted = await post({ url, payload, workspace: "cashier" });

    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toEqual({ code: "auth.role_not_held", message: "You don't hold that role." });
    expect(accepted.statusCode).toBe(400);
    expect(accepted.json()).toEqual({ code: "validation", message: "The request is invalid." });
  });

  test.each([
    { returned: "nothing", name: "get_me", body: "null" },
    { returned: "a text", name: "get_offline_functions", body: '"text"' },
  ])("answers JSON when the handler returns $returned", async ({ name, body }) => {
    const response = await post({ url: `/toy/${name}` });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(response.body).toBe(body);
  });

  test("fails a read that writes and keeps no row", async () => {
    const response = await post({ url: "/toy/list_suppliers" });

    const rows = await db.selectFrom("suppliers").select("id").where("id", "=", READ_SUPPLIER_ID).execute();
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ code: "internal", message: "Something went wrong." });
    expect(rows).toEqual([]);
  });

  test("answers 503 when another transaction holds the row lock", async () => {
    const held = await db.startTransaction().execute();

    onTestFinished(async () => {
      await held.rollback().execute();
    });

    await held.selectFrom("suppliers").select("id").where("id", "=", LOCKED_SUPPLIER_ID).forUpdate().execute();

    const response = await post({ url: "/toy/create_supplier" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ code: "internal", message: "The server is busy. Try again." });
  });
});
