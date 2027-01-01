import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptBusiness } from "../../support/insertReceiptBusiness.ts";
import { insertReceiptCategory } from "../../support/insertReceiptCategory.ts";
import { insertReceiptPhoto } from "../../support/insertReceiptPhoto.ts";
import { insertReceiptTag } from "../../support/insertReceiptTag.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postBehindGate } from "../../support/postBehindGate.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readStoredReceipt } from "../../support/readStoredReceipt.ts";

const PHOTO_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000121";
const RECEIPT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000122";
const BUSINESS_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000123";
const CATEGORY_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000124";
const TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000125";
const OTHER_TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000126";

const SEEDED_AT = "2026-01-01T00:00:00.000Z";

const TAX_REFUSAL = { statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field: "tax" } } };

const SAME_VALUES = {
  businessId: BUSINESS_ID,
  categoryId: CATEGORY_ID,
  merchant: "Shop",
  date: "2026-01-02",
  total: 100,
  tax: 10,
  note: "Note",
  tagIds: [TAG_ID],
};

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const update = (body: object) => postRpc({ app: seeded.app, cookies: ownerCookies, fn: "update_receipt", payload: { id: RECEIPT_ID, body } });

const readStored = () => readStoredReceipt({ db: seeded.db, id: RECEIPT_ID });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertReceiptPhoto({ db, id: PHOTO_ID, uploadedBy: ownerId });
  await insertReceiptBusiness({ db, id: BUSINESS_ID, name: "Update business" });
  await insertReceiptCategory({ db, id: CATEGORY_ID, name: "Update category" });
  await insertReceiptTag({ db, id: TAG_ID, name: "Update tag" });
  await insertReceiptTag({ db, id: OTHER_TAG_ID, name: "Other update tag" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await db.deleteFrom("receipts").execute();

  await insertReceipt({
    db,
    id: RECEIPT_ID,
    fileId: PHOTO_ID,
    createdBy: ownerId,
    businessId: BUSINESS_ID,
    categoryId: CATEGORY_ID,
    tax: 10,
    note: "Note",
    tagIds: [TAG_ID],
  });
});

afterAll(async () => {
  await seeded.close();
});

describe("two updates of one receipt", () => {
  test.each([
    { race: 25, first: { total: 50 }, second: { tax: 80 }, kept: { total: 50, tax: 10 } },
    { race: 26, first: { tax: 90 }, second: { total: 80 }, kept: { total: 100, tax: 90 } },
  ])("race $race: the second is checked against what the first saved", async ({ first, second, kept }) => {
    const { app, db } = seeded;

    const outcome = await postBehindGate({
      app,
      db,
      cookies: ownerCookies,
      gate: { table: "receipts", event: "update" },
      first: { fn: "update_receipt", payload: { id: RECEIPT_ID, body: first } },
      second: { fn: "update_receipt", payload: { id: RECEIPT_ID, body: second } },
    });

    const stored = await readStored();

    expect([outcome.isFirstHeld, outcome.isSecondWaiting]).toEqual([true, true]);
    expect(outcome.first.statusCode).toBe(200);
    expect(outcome.second).toEqual(TAX_REFUSAL);
    expect(stored).toMatchObject(kept);
  });
});

describe("updated_at of an updated receipt", () => {
  test.each([
    { name: "an empty body", body: {}, tagIds: [TAG_ID] },
    { name: "the values it already has", body: SAME_VALUES, tagIds: [TAG_ID] },
    { name: "only other tags", body: { tagIds: [OTHER_TAG_ID] }, tagIds: [OTHER_TAG_ID] },
  ])("stays after $name", async ({ body, tagIds }) => {
    const response = await update(body);

    const stored = await readStored();

    expect(response.statusCode).toBe(200);
    expect(response.json().updatedAt).toBe(SEEDED_AT);
    expect(stored?.updatedAt.toISOString()).toBe(SEEDED_AT);
    expect(stored?.tagIds).toEqual(tagIds);
  });

  test("moves after a changed field", async () => {
    const response = await update({ merchant: "Other shop" });

    const stored = await readStored();

    expect(response.statusCode).toBe(200);
    expect(stored?.merchant).toBe("Other shop");
    expect(stored?.updatedAt.getTime()).toBeGreaterThan(Date.parse(SEEDED_AT));
    expect(response.json().updatedAt).toBe(stored?.updatedAt.toISOString());
  });
});
