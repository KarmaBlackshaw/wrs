import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const FIRST_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000501";
const SECOND_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000502";

const DUPLICATE = { code: "supplier.duplicate_name", message: "A supplier with this name already exists.", details: { field: "name" } };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const create = (name: string) => postRpc({ app: seeded.app, cookies, fn: "create_supplier", payload: { body: { name } } });

const rename = (id: string, name: string) => postRpc({ app: seeded.app, cookies, fn: "update_supplier", payload: { id, body: { name } } });

const readNames = async () => {
  const rows = await seeded.db.selectFrom("suppliers").select("name").orderBy("name").execute();

  return rows.map(({ name }) => name);
};

const holdSuppliers = async () => {
  const held = await holdTransaction(seeded.db);
  await sql`lock table suppliers in share mode`.execute(held);

  return held;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  cookies = await logInCookies({ app: seeded.app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("purchase_receipt_lines").execute();
  await db.deleteFrom("purchase_receipts").execute();
  await db.deleteFrom("purchase_order_lines").execute();
  await db.deleteFrom("purchase_orders").execute();
  await db.deleteFrom("suppliers").execute();
  await insertSupplier({ db, id: FIRST_ID, name: "Aqua Parts" });
  await insertSupplier({ db, id: SECOND_ID, name: "Filter Works", isActive: false });
});

afterAll(async () => {
  await seeded.close();
});

describe("a supplier name is taken", () => {
  test.each(["Aqua Parts", "aQUA pARTS", "  Aqua Parts  ", "filter works"])("for a new supplier named '%s'", async (name) => {
    const response = await create(name);

    const names = await readNames();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(DUPLICATE);
    expect(names).toEqual(["Aqua Parts", "Filter Works"]);
  });

  test("for a rename to the name of another supplier in another case", async () => {
    const response = await rename(SECOND_ID, " AQUA PARTS ");

    const names = await readNames();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(DUPLICATE);
    expect(names).toEqual(["Aqua Parts", "Filter Works"]);
  });

  test("by only one of two suppliers created at the same moment", async () => {
    const held = await holdSuppliers();

    const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => create("Same Name"), second: () => create("same name") });

    const names = await readNames();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    expect(names.map((name) => name.toLowerCase())).toEqual(["aqua parts", "filter works", "same name"]);
  });

  test("by only one of two suppliers renamed at the same moment", async () => {
    const held = await holdSuppliers();

    const { areWaiting, responses } = await sendTwoWhileHeld({
      db: seeded.db,
      held,
      first: () => rename(FIRST_ID, "Same Name"),
      second: () => rename(SECOND_ID, "same name"),
    });

    const names = await readNames();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    expect(names.filter((name) => name.toLowerCase() === "same name")).toHaveLength(1);
  });
});
