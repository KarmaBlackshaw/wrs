import type { TReceiptReport } from "@wrs/contract/receipt";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createReceipt } from "../../../../domain/receipt/createReceipt.ts";
import { toBodyReader } from "../../../../lib/validation/toBodyReader.ts";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptBusiness } from "../../support/insertReceiptBusiness.ts";
import { insertReceiptCategory } from "../../support/insertReceiptCategory.ts";
import { insertReceiptPhoto } from "../../support/insertReceiptPhoto.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

const BUSINESS_ID = toId(131);
const CATEGORY_ID = toId(132);
const CHILD_ID = toId(133);
const EARLY_PHOTO_ID = toId(134);
const LATE_PHOTO_ID = toId(135);

const ROWS = [
  { slot: 141, date: "2026-01-01", businessId: BUSINESS_ID, categoryId: CATEGORY_ID, total: 2_147_483_647, tax: 1 },
  { slot: 142, date: "2026-01-02", businessId: BUSINESS_ID, categoryId: CHILD_ID, total: 2_147_483_647, tax: 99 },
  { slot: 143, date: "2026-01-03", businessId: undefined, categoryId: undefined, total: 101, tax: 33 },
  { slot: 144, date: "2026-01-04", businessId: undefined, categoryId: CHILD_ID, total: 99, tax: 0 },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;

const call = (request: TPostRpcCall) => postRpc({ app: seeded.app, cookies: ownerCookies, ...request });

const createToday = ({ fileId, now }: { fileId: string; now: string }) =>
  runHandler({
    db: seeded.db,
    actorId: ownerId,
    now: new Date(now),
    run: (ctx) => createReceipt(ctx, { readBody: toBodyReader({ body: { fileId, merchant: "Midnight", date: "2026-03-15", total: 100 } }) }),
  });

const readByPhoto = (fileId: string) =>
  seeded.db.selectFrom("receipts").select(["receipt_date as date", "created_at as createdAt"]).where("file_id", "=", fileId).execute();

const sumOf = (rows: readonly { total: number }[]) => rows.reduce((sum, row) => sum + row.total, 0);

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertReceiptBusiness({ db, id: BUSINESS_ID, name: "Report shop" });
  await insertReceiptCategory({ db, id: CATEGORY_ID, name: "Report main" });
  await insertReceiptCategory({ db, id: CHILD_ID, name: "Report child", parentId: CATEGORY_ID });

  for (const { slot } of ROWS) {
    await insertReceiptPhoto({ db, id: toId(slot), uploadedBy: ownerId });
  }

  await insertReceiptPhoto({ db, id: EARLY_PHOTO_ID, uploadedBy: ownerId });
  await insertReceiptPhoto({ db, id: LATE_PHOTO_ID, uploadedBy: ownerId });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("receipts").execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("get_receipt_report money", () => {
  test("totals equal the sum of the groups and of the items to the centavo", async () => {
    for (const { slot, ...values } of ROWS) {
      await insertReceipt({ db: seeded.db, id: toId(slot), fileId: toId(slot), createdBy: ownerId, ...values });
    }

    const response = await call({ fn: "get_receipt_report", payload: { query: {} } });
    const listResponse = await call({ fn: "list_receipts", payload: { query: { pageSize: 1 } } });

    const report: TReceiptReport = response.json();

    expect(response.statusCode).toBe(200);
    expect(report.totals).toEqual({ count: 4, total: 4_294_967_494, tax: 133 });

    expect(report.byCategory).toEqual([
      { label: "Report main › Report child", count: 2, total: 2_147_483_746 },
      { label: "Report main", count: 1, total: 2_147_483_647 },
      { label: "Uncategorized", count: 1, total: 101 },
    ]);

    expect(report.byBusiness).toEqual([
      { label: "Report shop", count: 2, total: 4_294_967_294 },
      { label: "Personal", count: 2, total: 200 },
    ]);

    expect(report.items.map(({ total, tax }) => ({ total, tax }))).toEqual(ROWS.map(({ total, tax }) => ({ total, tax })));
    expect([sumOf(report.byCategory), sumOf(report.byBusiness), sumOf(report.items)]).toEqual([4_294_967_494, 4_294_967_494, 4_294_967_494]);
    expect(listResponse.json().totals).toEqual({ total: 4_294_967_494, tax: 133 });
  });
});

describe("a receipt dated today at midnight in Manila", () => {
  test("is refused one millisecond before the day starts", async () => {
    const creating = createToday({ fileId: EARLY_PHOTO_ID, now: "2026-03-14T15:59:59.999Z" });

    await expect(creating).rejects.toMatchObject({
      statusCode: 400,
      body: { code: "validation", message: "Some fields are invalid.", details: { field: "date" } },
    });

    const receipts = await readByPhoto(EARLY_PHOTO_ID);

    expect(receipts).toEqual([]);
  });

  test("is saved one millisecond after the day starts", async () => {
    const created = await createToday({ fileId: LATE_PHOTO_ID, now: "2026-03-14T16:00:00.001Z" });

    const receipts = await readByPhoto(LATE_PHOTO_ID);

    expect(created.date).toBe("2026-03-15");
    expect(receipts).toEqual([{ date: "2026-03-15", createdAt: new Date("2026-03-14T16:00:00.001Z") }]);
  });
});
