import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptPhoto } from "../../support/insertReceiptPhoto.ts";
import { insertReceiptTag } from "../../support/insertReceiptTag.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postBehindGate } from "../../support/postBehindGate.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readStoredReceipt } from "../../support/readStoredReceipt.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const PHOTO_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000101";
const TAG_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000102";
const HELD_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000103";

const DUPLICATE = { code: "conflict", message: "This record already exists." };

const BODY = { fileId: PHOTO_ID, merchant: "Sent shop", date: "2026-01-02", total: 250 };

const CREATE: TPostRpcCall = { fn: "create_receipt", payload: { body: BODY } };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;

const create = (call: TPostRpcCall = CREATE) => postRpc({ app: seeded.app, cookies: ownerCookies, ...call });

const readPhotoReceipts = () => seeded.db.selectFrom("receipts").select(["id", "merchant"]).where("file_id", "=", PHOTO_ID).execute();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertReceiptPhoto({ db, id: PHOTO_ID, uploadedBy: ownerId });
  await insertReceiptTag({ db, id: TAG_ID, name: "Create tag" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("receipts").execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("the same create_receipt sent twice", () => {
  test("at once saves one receipt and answers 200 and 409, and 409 again afterwards", async () => {
    const { app, db } = seeded;

    const { isFirstHeld, isSecondWaiting, first, second } = await postBehindGate({
      app,
      db,
      cookies: ownerCookies,
      gate: { table: "receipts", event: "insert" },
      first: CREATE,
      second: CREATE,
    });

    const resend = await create();
    const receipts = await readPhotoReceipts();

    expect([isFirstHeld, isSecondWaiting]).toEqual([true, true]);
    expect(first.statusCode).toBe(200);
    expect(second).toEqual({ statusCode: 409, body: DUPLICATE });
    expect(resend.statusCode).toBe(409);
    expect(resend.json()).toEqual(DUPLICATE);
    expect(receipts).toEqual([{ id: first.body.id, merchant: "Sent shop" }]);

    const stored = await readStoredReceipt({ db, id: first.body.id });

    expect(stored).toMatchObject({
      fileId: PHOTO_ID,
      businessId: null,
      categoryId: null,
      date: "2026-01-02",
      total: 250,
      tax: 0,
      note: null,
      createdBy: ownerId,
      tagIds: [],
    });
  });

  test("saves the waiting one when the first is undone", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await insertReceipt({ db: held, id: HELD_ID, fileId: PHOTO_ID, createdBy: ownerId, merchant: "Held shop" });

    const call = startTracked(() => create());
    const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
    await held.rollback().execute();
    const response = await call.result;

    const receipts = await readPhotoReceipts();

    expect(isWaiting).toBe(true);
    expect(response.statusCode).toBe(200);
    expect(receipts).toEqual([{ id: response.json().id, merchant: "Sent shop" }]);
  });
});

describe("a create_receipt that fails on a tag", () => {
  test("leaves no receipt when the tag link cannot be saved", async () => {
    const { db } = seeded;

    await sql
      .raw(
        "create function public.a_link_failure() returns trigger language plpgsql as $$ begin raise exception using errcode = 'foreign_key_violation'; end $$"
      )
      .execute(db);

    await sql.raw("create trigger a_link_failure before insert on public.receipt_tag_links for each row execute function public.a_link_failure()").execute(db);

    onTestFinished(async () => {
      await sql.raw("drop trigger if exists a_link_failure on public.receipt_tag_links").execute(db);
      await sql.raw("drop function if exists public.a_link_failure()").execute(db);
    });

    const response = await create({ fn: "create_receipt", payload: { body: { ...BODY, tagIds: [TAG_ID] } } });

    const receipts = await readPhotoReceipts();

    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({ code: "reference.not_found", message: "A referenced record does not exist." });
    expect(receipts).toEqual([]);
  });
});
