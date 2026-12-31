import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type Transaction } from "kysely";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import type { TAccess } from "../../../access/checkAccess.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { makeCtx, type TCtx } from "../../../lib/context/makeCtx.ts";
import { defineLateBodyRpc } from "../../../rpc/defineLateBodyRpc.ts";

vi.mock("../../../lib/context/makeCtx.ts", () => ({ makeCtx: vi.fn() }));

const schemas = { args: z.strictObject({ id: lookupIdSchema, body: z.strictObject({ name: z.string() }) }), result: z.unknown() };

const ID = "00000000-0000-4000-8000-000100000001";

const SIGNED_IN: TAccess = { kind: "signedIn", reason: "test" };

const INVALID_REQUEST = { statusCode: 400, body: { code: "validation", message: "The request is invalid." } };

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

type THandle = Parameters<typeof defineLateBodyRpc<{ name: string }, typeof schemas.result>>[1]["handle"];

const runEntry = ({ handle, rawArgs, access = SIGNED_IN }: { handle: THandle; rawArgs: unknown; access?: TAccess }) => {
  const entry = defineLateBodyRpc(schemas, { access, handle });

  return db.transaction().execute(async (trx) => {
    vi.mocked(makeCtx).mockResolvedValue(toWasherCtx(trx));

    return entry.run({ trx, rawArgs });
  });
};

const returnBody: THandle = async (_ctx, { readBody }) => readBody();

describe("defineLateBodyRpc", () => {
  test("checks access before it reads the arguments", async () => {
    const handle = vi.fn(returnBody);

    const run = runEntry({ handle, rawArgs: { id: "1" }, access: { kind: "workspace", reason: "test" } });

    await expect(run).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_not_held" } });
    expect(handle).not.toHaveBeenCalled();
  });

  test("refuses a bad id before the handler", async () => {
    const handle = vi.fn(returnBody);

    const run = runEntry({ handle, rawArgs: { id: "1", body: { name: "Yard" } } });

    await expect(run).rejects.toMatchObject(INVALID_REQUEST);
    expect(handle).not.toHaveBeenCalled();
  });

  test("lets the handler act before it reads a bad body", async () => {
    const handle = vi.fn<THandle>(async (_ctx, { id }) => id);

    const result = await runEntry({ handle, rawArgs: { id: ID, body: { name: 1 } } });

    expect(result).toBe(ID);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      title: "a bad body, and names the field",
      rawArgs: { id: ID, body: { name: 1 } },
      error: { statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field: "name" } } },
    },
    { title: "an extra key", rawArgs: { id: ID, body: { name: "Yard" }, extra: 1 }, error: INVALID_REQUEST },
  ])("refuses $title when the body is read", async ({ rawArgs, error }) => {
    const handle = vi.fn(returnBody);

    const run = runEntry({ handle, rawArgs });

    await expect(run).rejects.toMatchObject(error);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  test("returns the body of a good call", async () => {
    const result = await runEntry({ handle: returnBody, rawArgs: { id: null, body: { name: "Yard" } } });

    expect(result).toStrictEqual({ name: "Yard" });
  });
});
