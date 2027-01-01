import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";
import { openSeededDb } from "../support/openSeededDb.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { setActive } from "../support/setActive.ts";

type TFileRpcName = "create_file" | "list_attachments" | "create_attachment" | "delete_attachment";

const AT = "2026-01-01T00:00:00Z";

const NAMES = ["create_file", "list_attachments", "create_attachment", "delete_attachment"] satisfies TFileRpcName[];

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000e11";
const CASHIER_FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000f11";
const MISSING_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000fee";

const RAW_ARGS = {
  create_file: { body: { id: MISSING_ID, originalName: "a.png" } },
  list_attachments: { query: { recordType: "consumable", recordId: CONSUMABLE_ID } },
  create_attachment: { body: { recordType: "consumable", recordId: CONSUMABLE_ID, fileId: CASHIER_FILE_ID } },
  delete_attachment: { id: MISSING_ID },
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let inactiveId: string;

const call = ({ name, actorId, rawArgs }: { name: TFileRpcName; actorId: string; rawArgs: unknown }) =>
  seeded.db.transaction().execute((trx) => rpcRegistry[name].run({ trx, rawArgs, actorId, workspace: "owner" }));

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  inactiveId = await readEmployeeId({ db, username: "rider2" });

  await db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    await sql`insert into consumables (id, created_at, name, unit, kind) values (${CONSUMABLE_ID}, ${AT}, 'Filter', 'pc', 'general')`.execute(trx);
  });

  await db
    .insertInto("files")
    .values({ id: CASHIER_FILE_ID, uploaded_by: cashierId, original_name: "photo.png", mime: "image/png", size: 1, created_at: AT })
    .execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("the file RPC entries", () => {
  test("the registry holds the four functions", () => {
    const names = NAMES.map((name) => ({ name, kind: rpcRegistry[name].access.kind }));

    expect(names).toStrictEqual(NAMES.map((name) => ({ name, kind: "activeEmployee" })));
  });

  test.each(NAMES)("an inactive employee is refused by %s with 401", async (name) => {
    await setActive({ db: seeded.db, employeeId: inactiveId, isActive: false });

    try {
      const running = call({ name, actorId: inactiveId, rawArgs: RAW_ARGS[name] });

      await expect(running).rejects.toMatchObject({ statusCode: 401 });
    } finally {
      await setActive({ db: seeded.db, employeeId: inactiveId, isActive: true });
    }
  });

  test("create_file with a text body is 400 Some fields are invalid. with no details", async () => {
    const error = await call({ name: "create_file", actorId: ownerId, rawArgs: { body: "text" } }).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ statusCode: 400 });
    expect(error).toHaveProperty("body", { code: "validation", message: "Some fields are invalid." });
  });

  test("create_attachment with a file of another employee is 422 reference.not_found with details.field fileId", async () => {
    const running = call({ name: "create_attachment", actorId: ownerId, rawArgs: RAW_ARGS.create_attachment });

    await expect(running).rejects.toMatchObject({
      statusCode: 422,
      body: { code: "reference.not_found", message: "Referenced record not found.", details: { field: "fileId" } },
    });
  });
});
