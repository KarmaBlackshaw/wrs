import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type Transaction } from "kysely";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import type { TDatabase } from "../../../db/createDb.ts";
import { makeCtx, type TCtx } from "../../../lib/context/makeCtx.ts";
import { defineRpc } from "../../../rpc/defineRpc.ts";

vi.mock("../../../lib/context/makeCtx.ts", () => ({ makeCtx: vi.fn() }));

const schemas = { args: z.strictObject({}), result: z.string() };
const handle = () => "ok";

const db = new Kysely<TDatabase>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (instance) => new PostgresIntrospector(instance),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

const toWasherCtx = (trx: Transaction<TDatabase>): TCtx => ({
  trx,
  actor: {
    id: "00000000-0000-4000-8000-000100000005",
    username: "washer",
    firstName: "Boyet",
    lastName: "Washer",
    phone: null,
    role: { id: "00000000-0000-4000-a000-000000000004", name: "Washer" },
    permissions: [],
    workspaces: [],
    isActive: true,
  },
  now: new Date("2026-01-01T00:00:00Z"),
  serverNow: new Date("2026-01-01T00:00:00Z"),
  can: () => false,
});

describe("defineRpc", () => {
  test("runs the guard before it parses the arguments", async () => {
    const handler = vi.fn(handle);
    const entry = defineRpc(schemas, { access: { kind: "workspace", reason: "test" }, handle: handler });

    await db.transaction().execute(async (trx) => {
      vi.mocked(makeCtx).mockResolvedValue(toWasherCtx(trx));

      await expect(entry.run({ trx, rawArgs: { extra: 1 } })).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_not_held" } });
    });

    expect(handler).not.toHaveBeenCalled();
  });

  test("parses the arguments before the handler", async () => {
    const handler = vi.fn(handle);
    const entry = defineRpc(schemas, { access: { kind: "signedIn", reason: "test" }, handle: handler });

    await db.transaction().execute(async (trx) => {
      vi.mocked(makeCtx).mockResolvedValue(toWasherCtx(trx));

      await expect(entry.run({ trx, rawArgs: { extra: 1 } })).rejects.toMatchObject({ statusCode: 400 });
      expect(handler).not.toHaveBeenCalled();
      await expect(entry.run({ trx, rawArgs: {} })).resolves.toBe("ok");
    });
  });

  test("does not compile without a full access rule or with another result type", () => {
    // @ts-expect-error access is required
    defineRpc(schemas, { handle });
    // @ts-expect-error a permission list is never empty
    defineRpc(schemas, { access: { kind: "anyOf", permissions: [] }, handle });
    // @ts-expect-error allOf needs two permissions
    defineRpc(schemas, { access: { kind: "allOf", permissions: ["sales.view"] }, handle });
    // @ts-expect-error a rule without permissions needs a reason
    defineRpc(schemas, { access: { kind: "workspace" }, handle });
    // @ts-expect-error the handler returns what the result schema says
    defineRpc(schemas, { access: { kind: "signedIn", reason: "test" }, handle: () => 1 });
  });
});
