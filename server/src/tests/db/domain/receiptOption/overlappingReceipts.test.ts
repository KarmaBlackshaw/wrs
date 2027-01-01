import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const BUSINESS_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000061";
const CATEGORY_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000062";
const TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000063";
const RECEIPT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000064";

const CREATED_AT = "2026-01-01T00:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;
let receipt: { id: string; created_at: string; file_id: string; merchant: string; receipt_date: string; total: number; created_by: string };

type THeld = Awaited<ReturnType<typeof holdTransaction>>;

const RENAMES: { option: string; fn: TPostRpcCall["fn"]; id: string; holdRename: (held: THeld) => Promise<void> }[] = [
  {
    option: "business",
    fn: "update_receipt_business",
    id: BUSINESS_ID,
    holdRename: async (held) => {
      await held.updateTable("receipt_businesses").set({ name: "Renamed by another" }).where("id", "=", BUSINESS_ID).execute();

      await held
        .insertInto("receipts")
        .values({ ...receipt, business_id: BUSINESS_ID, category_id: null })
        .execute();
    },
  },
  {
    option: "category",
    fn: "update_receipt_category",
    id: CATEGORY_ID,
    holdRename: async (held) => {
      await held.updateTable("receipt_categories").set({ name: "Renamed by another" }).where("id", "=", CATEGORY_ID).execute();

      await held
        .insertInto("receipts")
        .values({ ...receipt, business_id: null, category_id: CATEGORY_ID })
        .execute();
    },
  },
  {
    option: "tag",
    fn: "update_receipt_tag",
    id: TAG_ID,
    holdRename: async (held) => {
      await held.updateTable("receipt_tags").set({ name: "Renamed by another" }).where("id", "=", TAG_ID).execute();

      await held
        .insertInto("receipts")
        .values({ ...receipt, business_id: null, category_id: null })
        .execute();

      await held.insertInto("receipt_tag_links").values({ receipt_id: RECEIPT_ID, tag_id: TAG_ID }).execute();
    },
  },
];

const sendWhileHeld = async (held: THeld, { fn, payload }: TPostRpcCall) => {
  const call = startTracked(() => postRpc({ app: seeded.app, cookies: ownerCookies, fn, payload }));
  const isWaiting = await waitForLockWait({ db: seeded.db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  return { isWaiting, statusCode: response.statusCode, body: response.json() };
};

const readReceipt = () =>
  seeded.db.selectFrom("receipts").select(["business_id as businessId", "category_id as categoryId"]).where("id", "=", RECEIPT_ID).executeTakeFirst();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  const ownerId = await readEmployeeId({ db, username: "owner" });
  const file = await db.selectFrom("files").select("id").orderBy("id").limit(1).executeTakeFirstOrThrow();

  receipt = {
    id: RECEIPT_ID,
    created_at: CREATED_AT,
    file_id: file.id,
    merchant: "Shop",
    receipt_date: "2026-01-02",
    total: 100,
    created_by: ownerId,
  };

  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("receipts").where("id", "=", RECEIPT_ID).execute();
  await db.deleteFrom("receipt_businesses").where("id", "=", BUSINESS_ID).execute();
  await db.deleteFrom("receipt_categories").where("id", "=", CATEGORY_ID).execute();
  await db.deleteFrom("receipt_tags").where("id", "=", TAG_ID).execute();

  await db.insertInto("receipt_businesses").values({ id: BUSINESS_ID, created_at: CREATED_AT, name: "Held business" }).execute();
  await db.insertInto("receipt_categories").values({ id: CATEGORY_ID, created_at: CREATED_AT, parent_id: null, name: "Held category" }).execute();
  await db.insertInto("receipt_tags").values({ id: TAG_ID, created_at: CREATED_AT, name: "Held tag" }).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("a receipt option changed while someone else uses it", () => {
  test("a business that gets a receipt while it is deleted stays", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);

    await held
      .insertInto("receipts")
      .values({ ...receipt, business_id: BUSINESS_ID, category_id: null })
      .execute();

    const { isWaiting, statusCode, body } = await sendWhileHeld(held, { fn: "delete_receipt_business", payload: { id: BUSINESS_ID } });

    const business = await db.selectFrom("receipt_businesses").select("id").where("id", "=", BUSINESS_ID).executeTakeFirst();
    const stored = await readReceipt();
    expect(isWaiting).toBe(true);
    expect(statusCode).toBe(422);
    expect(body).toMatchObject({ code: "reference.not_found" });
    expect(business).toEqual({ id: BUSINESS_ID });
    expect(stored).toEqual({ businessId: BUSINESS_ID, categoryId: null });
  });

  test("a receipt filed under a category while it is deleted loses the category", async () => {
    const held = await holdTransaction(seeded.db);

    await held
      .insertInto("receipts")
      .values({ ...receipt, business_id: null, category_id: CATEGORY_ID })
      .execute();

    const { isWaiting, statusCode } = await sendWhileHeld(held, { fn: "delete_receipt_category", payload: { id: CATEGORY_ID } });

    const stored = await readReceipt();
    expect(isWaiting).toBe(true);
    expect(statusCode).toBe(200);
    expect(stored).toEqual({ businessId: null, categoryId: null });
  });

  test("a receipt tagged while the tag is deleted loses the tag", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);

    await held
      .insertInto("receipts")
      .values({ ...receipt, business_id: null, category_id: null })
      .execute();

    await held.insertInto("receipt_tag_links").values({ receipt_id: RECEIPT_ID, tag_id: TAG_ID }).execute();

    const { isWaiting, statusCode } = await sendWhileHeld(held, { fn: "delete_receipt_tag", payload: { id: TAG_ID } });

    const stored = await readReceipt();
    const links = await db.selectFrom("receipt_tag_links").select("receipt_id").where("tag_id", "=", TAG_ID).execute();
    expect(isWaiting).toBe(true);
    expect(statusCode).toBe(200);
    expect(stored).toEqual({ businessId: null, categoryId: null });
    expect(links).toEqual([]);
  });

  test("no subcategory is left without a parent", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await held.deleteFrom("receipt_categories").where("id", "=", CATEGORY_ID).execute();

    const { isWaiting, statusCode, body } = await sendWhileHeld(held, {
      fn: "create_receipt_category",
      payload: { body: { parentId: CATEGORY_ID, name: "Orphan" } },
    });

    const orphans = await db.selectFrom("receipt_categories").select("id").where("name", "=", "Orphan").execute();
    expect(isWaiting).toBe(true);
    expect(statusCode).toBe(422);
    expect(body).toMatchObject({ code: "reference.not_found", message: "A referenced record does not exist." });
    expect(orphans).toEqual([]);
  });

  test.each(RENAMES)("a $option rename counts a receipt that was added while it waited", async ({ fn, id, holdRename }) => {
    const held = await holdTransaction(seeded.db);
    await holdRename(held);

    const { isWaiting, statusCode, body } = await sendWhileHeld(held, { fn, payload: { id, body: { name: "Renamed" } } });

    expect(isWaiting).toBe(true);
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({ name: "Renamed", receiptCount: 1 });
  });
});
