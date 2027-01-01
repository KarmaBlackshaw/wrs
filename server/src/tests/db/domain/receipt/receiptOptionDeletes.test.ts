import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptBusiness } from "../../support/insertReceiptBusiness.ts";
import { insertReceiptCategory } from "../../support/insertReceiptCategory.ts";
import { insertReceiptPhoto } from "../../support/insertReceiptPhoto.ts";
import { insertReceiptTag } from "../../support/insertReceiptTag.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postBehindGate } from "../../support/postBehindGate.ts";
import type { TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readStoredReceipt } from "../../support/readStoredReceipt.ts";

const BUSINESS_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000111";
const CATEGORY_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000112";
const CHILD_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000113";
const TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000114";
const OTHER_TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000115";
const RECEIPT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000116";
const RECEIPT_PHOTO_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000117";
const NEW_PHOTO_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000118";

const GENERAL_REFUSAL = { statusCode: 422, body: { code: "reference.not_found", message: "A referenced record does not exist." } };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;

type TRace = Pick<Parameters<typeof postBehindGate>[0], "gate" | "first" | "second">;

const race = (calls: TRace) => postBehindGate({ app: seeded.app, db: seeded.db, cookies: ownerCookies, ...calls });

const createCall = (links: { businessId?: string; categoryId?: string; tagIds?: string[] }): TPostRpcCall => ({
  fn: "create_receipt",
  payload: { body: { fileId: NEW_PHOTO_ID, merchant: "New shop", date: "2026-01-02", total: 100, ...links } },
});

const updateCall = (body: object): TPostRpcCall => ({ fn: "update_receipt", payload: { id: RECEIPT_ID, body } });

const seedReceipt = (links: { categoryId?: string; tagIds?: string[] } = {}) =>
  insertReceipt({ db: seeded.db, id: RECEIPT_ID, fileId: RECEIPT_PHOTO_ID, createdBy: ownerId, ...links });

const readExisting = () => readStoredReceipt({ db: seeded.db, id: RECEIPT_ID });

const readCreated = () =>
  seeded.db.selectFrom("receipts").select(["business_id as businessId", "category_id as categoryId"]).where("file_id", "=", NEW_PHOTO_ID).execute();

const readOptionIds = async (table: "receipt_businesses" | "receipt_categories" | "receipt_tags", id: string) => {
  const rows = await seeded.db.selectFrom(table).select("id").where("id", "=", id).execute();

  return rows.map((row) => row.id);
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertReceiptPhoto({ db, id: RECEIPT_PHOTO_ID, uploadedBy: ownerId });
  await insertReceiptPhoto({ db, id: NEW_PHOTO_ID, uploadedBy: ownerId });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("receipts").execute();
  await db.deleteFrom("receipt_businesses").where("id", "=", BUSINESS_ID).execute();
  await db.deleteFrom("receipt_categories").where("id", "=", CATEGORY_ID).execute();
  await db.deleteFrom("receipt_tags").where("id", "in", [TAG_ID, OTHER_TAG_ID]).execute();

  await insertReceiptBusiness({ db, id: BUSINESS_ID, name: "Raced business" });
  await insertReceiptCategory({ db, id: CATEGORY_ID, name: "Raced category" });
  await insertReceiptCategory({ db, id: CHILD_ID, name: "Raced child", parentId: CATEGORY_ID });
  await insertReceiptTag({ db, id: TAG_ID, name: "Raced tag" });
  await insertReceiptTag({ db, id: OTHER_TAG_ID, name: "Kept tag" });
});

afterAll(async () => {
  await seeded.close();
});

describe("create_receipt against an option delete", () => {
  test("race 1: a business deleted while a receipt gets it stays", async () => {
    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipts", event: "insert" },
      first: createCall({ businessId: BUSINESS_ID }),
      second: { fn: "delete_receipt_business", payload: { id: BUSINESS_ID } },
    });

    const created = await readCreated();
    const businesses = await readOptionIds("receipt_businesses", BUSINESS_ID);

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(created).toEqual([{ businessId: BUSINESS_ID, categoryId: null }]);
    expect(businesses).toEqual([BUSINESS_ID]);
  });

  test("race 2: a receipt for a business being deleted is not saved", async () => {
    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_businesses", event: "delete" },
      first: { fn: "delete_receipt_business", payload: { id: BUSINESS_ID } },
      second: createCall({ businessId: BUSINESS_ID }),
    });

    const created = await readCreated();
    const businesses = await readOptionIds("receipt_businesses", BUSINESS_ID);

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(created).toEqual([]);
    expect(businesses).toEqual([]);
  });

  test("race 4: a receipt for a category being deleted is not saved", async () => {
    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_categories", event: "delete" },
      first: { fn: "delete_receipt_category", payload: { id: CATEGORY_ID } },
      second: createCall({ categoryId: CATEGORY_ID }),
    });

    const created = await readCreated();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(created).toEqual([]);
  });

  test("race 6: a receipt for a child of a main category being deleted is not saved", async () => {
    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_categories", event: "delete" },
      first: { fn: "delete_receipt_category", payload: { id: CATEGORY_ID } },
      second: createCall({ categoryId: CHILD_ID }),
    });

    const created = await readCreated();
    const children = await readOptionIds("receipt_categories", CHILD_ID);

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(created).toEqual([]);
    expect(children).toEqual([]);
  });

  test("race 9: a receipt with a tag being deleted is not saved at all", async () => {
    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_tags", event: "delete" },
      first: { fn: "delete_receipt_tag", payload: { id: TAG_ID } },
      second: createCall({ tagIds: [TAG_ID] }),
    });

    const created = await readCreated();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(created).toEqual([]);
  });
});

describe("update_receipt against an option delete", () => {
  test("race 11: an update to a business being deleted changes nothing", async () => {
    await seedReceipt();

    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_businesses", event: "delete" },
      first: { fn: "delete_receipt_business", payload: { id: BUSINESS_ID } },
      second: updateCall({ businessId: BUSINESS_ID, merchant: "Changed" }),
    });

    const stored = await readExisting();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(stored).toMatchObject({ businessId: null, merchant: "Shop" });
  });

  test("race 15: an update to a category being deleted changes nothing", async () => {
    await seedReceipt();

    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_categories", event: "delete" },
      first: { fn: "delete_receipt_category", payload: { id: CATEGORY_ID } },
      second: updateCall({ categoryId: CATEGORY_ID, merchant: "Changed" }),
    });

    const stored = await readExisting();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(stored).toMatchObject({ categoryId: null, merchant: "Shop" });
  });

  test("race 18: the full form that sends its own category, deleted meanwhile, is told the category is gone", async () => {
    await seedReceipt({ categoryId: CATEGORY_ID });

    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_categories", event: "delete" },
      first: { fn: "delete_receipt_category", payload: { id: CATEGORY_ID } },
      second: updateCall({
        businessId: null,
        categoryId: CATEGORY_ID,
        merchant: "Changed",
        date: "2026-01-02",
        total: 100,
        tax: 0,
        note: null,
        tagIds: [],
      }),
    });

    const stored = await readExisting();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);

    expect(second).toEqual({
      statusCode: 422,
      body: { code: "reference.not_found", message: "The selected category was not found.", details: { field: "categoryId" } },
    });

    expect(stored).toMatchObject({ categoryId: null, merchant: "Shop" });
  });

  test("race 21: an update to a tag being deleted keeps the old links and values", async () => {
    await seedReceipt({ tagIds: [OTHER_TAG_ID] });

    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_tags", event: "delete" },
      first: { fn: "delete_receipt_tag", payload: { id: TAG_ID } },
      second: updateCall({ tagIds: [TAG_ID], merchant: "Changed" }),
    });

    const stored = await readExisting();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(stored).toMatchObject({ tagIds: [OTHER_TAG_ID], merchant: "Shop" });
  });

  test("race 22: an update that sends its own tag, deleted meanwhile, changes nothing", async () => {
    await seedReceipt({ tagIds: [TAG_ID] });

    const { isFirstHeld, isSecondWaiting, first, second } = await race({
      gate: { table: "receipt_tags", event: "delete" },
      first: { fn: "delete_receipt_tag", payload: { id: TAG_ID } },
      second: updateCall({ tagIds: [TAG_ID], merchant: "Changed" }),
    });

    const stored = await readExisting();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual(GENERAL_REFUSAL);
    expect(stored).toMatchObject({ tagIds: [], merchant: "Shop" });
  });
});
