import { rpcContract } from "@wrs/contract/rpc/index";
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type Transaction } from "kysely";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import type { TAccess } from "../../../access/checkAccess.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { makeCtx, type TCtx } from "../../../lib/context/makeCtx.ts";
import { defineObjectArgRpc } from "../../../rpc/defineObjectArgRpc.ts";

vi.mock("../../../lib/context/makeCtx.ts", () => ({ makeCtx: vi.fn() }));

const SIGNED_IN: TAccess = { kind: "signedIn", reason: "test" };

const ID = "00000000-0000-4000-8000-000100000001";

const NOT_OBJECT_ERROR = { code: "validation", message: "Some fields are invalid." };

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

const schemas = { args: z.unknown(), result: z.unknown() };

type THandle = Parameters<typeof defineObjectArgRpc<typeof schemas.args, typeof schemas.result>>[1]["handle"];

type TRunEntryOptions = {
  handle: THandle;
  rawArgs: unknown;
  objectArg?: "body" | "query";
  access?: TAccess;
  contract?: { args: z.ZodType; result: z.ZodType };
};

const runEntry = ({ handle, rawArgs, objectArg = "body", access = SIGNED_IN, contract = schemas }: TRunEntryOptions) => {
  const entry = defineObjectArgRpc(contract, { objectArg, access, handle });

  return db.transaction().execute(async (trx) => {
    vi.mocked(makeCtx).mockResolvedValue(toWasherCtx(trx));

    return entry.run({ trx, rawArgs });
  });
};

const echo: THandle = async (_ctx, args) => args;

describe("defineObjectArgRpc", () => {
  test("checks access before it reads the arguments", async () => {
    const handle = vi.fn(echo);

    const run = runEntry({ handle, rawArgs: { body: null }, access: { kind: "workspace", reason: "test" } });

    await expect(run).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_not_held" } });
    expect(handle).not.toHaveBeenCalled();
  });

  test.each([null, "text", ["a"], 1])("a body of %j is 400 with no details", async (body) => {
    const handle = vi.fn(echo);

    const error = await runEntry({ handle, rawArgs: { body } }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ statusCode: 400 });
    expect(error).toHaveProperty("body", NOT_OBJECT_ERROR);
    expect(handle).not.toHaveBeenCalled();
  });

  test("a query of null is 400 with no details", async () => {
    const handle = vi.fn(echo);

    const error = await runEntry({ handle, rawArgs: { query: null }, objectArg: "query" }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ statusCode: 400 });
    expect(error).toHaveProperty("body", NOT_OBJECT_ERROR);
    expect(handle).not.toHaveBeenCalled();
  });

  test("an omitted query names recordType", async () => {
    const handle = vi.fn(echo);

    const run = runEntry({ handle, rawArgs: {}, objectArg: "query", contract: rpcContract.list_attachments });

    await expect(run).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field: "recordType" } } });
    expect(handle).not.toHaveBeenCalled();
  });

  test.each([
    { title: "id", body: { id: "x", originalName: "a" }, field: "id" },
    { title: "originalName", body: { id: ID, originalName: 1 }, field: "originalName" },
  ])("a bad $title inside the body names that field", async ({ body, field }) => {
    const handle = vi.fn(echo);

    const run = runEntry({ handle, rawArgs: { body }, contract: rpcContract.create_file });

    await expect(run).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field } } });
    expect(handle).not.toHaveBeenCalled();
  });

  test("an extra top-level key is The request is invalid.", async () => {
    const handle = vi.fn(echo);

    const run = runEntry({ handle, rawArgs: { body: { id: ID, originalName: "a" }, extra: 1 }, contract: rpcContract.create_file });

    await expect(run).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", message: "The request is invalid." } });
    expect(handle).not.toHaveBeenCalled();
  });

  test("a good call passes the parsed args to the handler once", async () => {
    const handle = vi.fn(echo);
    const body = { id: ID, originalName: "a", mime: 1, size: "big", uploadedBy: { nested: true } };

    const result = await runEntry({ handle, rawArgs: { body }, contract: rpcContract.create_file });

    expect(result).toStrictEqual({ body });
    expect(handle).toHaveBeenCalledTimes(1);
  });
});
