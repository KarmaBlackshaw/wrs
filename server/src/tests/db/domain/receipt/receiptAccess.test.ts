import type { TPermission } from "@wrs/contract/permission";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { PNG_BYTES } from "../../../unit/support/sampleBytes.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertFileObject } from "../../support/insertFileObject.ts";
import { insertReceipt } from "../../support/insertReceipt.ts";
import { insertReceiptPhoto } from "../../support/insertReceiptPhoto.ts";
import { insertRole } from "../../support/insertRole.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { SEEDED_PASSWORD } from "../../support/seededPassword.ts";
import { toEmployeeBody } from "../../support/toEmployeeBody.ts";
import { toPermissionsWithout } from "../../support/toPermissionsWithout.ts";
import { writeStoredFile } from "../../support/writeStoredFile.ts";

type TActorName = "owner" | "cashier" | "rider1" | "washer" | "helper" | "rider2" | "multi" | "outsider";

type TIds = { actorId: string; creatorId: string; receiptId: string; photoId: string; newPhotoId: string };

type TCall = {
  fn: TPostRpcCall["fn"];
  need: "view" | "manage";
  toPayload: (ids: TIds) => object;
  toOutcome: (ids: TIds) => { body: object; stored: object[] };
};

const toId = (slot: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f${String(slot).padStart(10, "0")}`;

const NOT_HELD = { code: "auth.role_not_held", message: "You don't hold that role." };

const FORBIDDEN = { code: "auth.role_forbidden", message: "Your role can't do this." };

const NOT_FOUND = { code: "not_found", message: "Not found." };

const ACTORS: { actor: string; username: TActorName; refusals: { view?: object; manage?: object } }[] = [
  { actor: "the owner", username: "owner", refusals: {} },
  { actor: "the cashier", username: "cashier", refusals: { view: NOT_HELD, manage: NOT_HELD } },
  { actor: "the rider", username: "rider1", refusals: { view: NOT_HELD, manage: NOT_HELD } },
  { actor: "the washer", username: "washer", refusals: { view: NOT_HELD, manage: NOT_HELD } },
  { actor: "the helper", username: "helper", refusals: { view: NOT_HELD, manage: NOT_HELD } },
  { actor: "a role with only receipts.view", username: "rider2", refusals: { manage: FORBIDDEN } },
  { actor: "a role with only receipts.manage", username: "multi", refusals: {} },
  { actor: "a role with everything but receipts", username: "outsider", refusals: { view: FORBIDDEN, manage: FORBIDDEN } },
];

const CUSTOM_ROLES: { username: TActorName; roleId: string; permissions: TPermission[] }[] = [
  { username: "rider2", roleId: toId(151), permissions: ["receipts.view"] },
  { username: "multi", roleId: toId(152), permissions: ["receipts.manage"] },
  { username: "outsider", roleId: toId(153), permissions: toPermissionsWithout("receipts.view") },
];

const toUnchanged = ({ receiptId, creatorId }: TIds) => [{ id: receiptId, merchant: "Shop", createdBy: creatorId }];

const CALLS: TCall[] = [
  {
    fn: "list_receipts",
    need: "view",
    toPayload: () => ({ query: {} }),
    toOutcome: (ids) => ({ body: { total: 1, items: [{ id: ids.receiptId, createdBy: ids.creatorId }] }, stored: toUnchanged(ids) }),
  },
  {
    fn: "get_receipt",
    need: "view",
    toPayload: ({ receiptId }) => ({ id: receiptId }),
    toOutcome: (ids) => ({ body: { id: ids.receiptId, createdBy: ids.creatorId, merchant: "Shop" }, stored: toUnchanged(ids) }),
  },
  {
    fn: "get_receipt_report",
    need: "view",
    toPayload: () => ({ query: {} }),
    toOutcome: (ids) => ({ body: { totals: { count: 1, total: 100, tax: 0 } }, stored: toUnchanged(ids) }),
  },
  {
    fn: "create_receipt",
    need: "manage",
    toPayload: ({ newPhotoId }) => ({ body: { fileId: newPhotoId, merchant: "New shop", date: "2026-01-02", total: 200 } }),
    toOutcome: (ids) => ({
      body: { merchant: "New shop", createdBy: ids.actorId },
      stored: [{ merchant: "New shop", createdBy: ids.actorId }, ...toUnchanged(ids)],
    }),
  },
  {
    fn: "update_receipt",
    need: "manage",
    toPayload: ({ receiptId }) => ({ id: receiptId, body: { merchant: "Changed" } }),
    toOutcome: ({ receiptId, creatorId }) => ({
      body: { merchant: "Changed", createdBy: creatorId },
      stored: [{ id: receiptId, merchant: "Changed", createdBy: creatorId }],
    }),
  },
  {
    fn: "delete_receipt",
    need: "manage",
    toPayload: ({ receiptId }) => ({ id: receiptId }),
    toOutcome: ({ photoId }) => ({ body: { fileId: photoId }, stored: [] }),
  },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
const employeeIds = new Map<TActorName, string>();
const cookieJars = new Map<TActorName, Record<string, string>>();
let slot = 1000;

const nextId = () => {
  slot += 1;

  return toId(slot);
};

const toEmployeeId = (username: TActorName) => employeeIds.get(username) ?? "";

const toCookiesOf = (username: TActorName) => cookieJars.get(username) ?? {};

const readReceipts = () => seeded.db.selectFrom("receipts").select(["id", "merchant", "created_by as createdBy"]).orderBy("merchant").execute();

const openPhoto = ({ username, id }: { username: TActorName; id: string }) =>
  seeded.app.inject({ method: "GET", url: `/api/files/${id}`, cookies: toCookiesOf(username) });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const ownerCookies = await logInCookies({ app, username: "owner" });

  await postRpc({
    app,
    cookies: ownerCookies,
    fn: "create_employee",
    payload: { body: toEmployeeBody({ username: "outsider", password: SEEDED_PASSWORD }) },
  });

  for (const { username, roleId, permissions } of CUSTOM_ROLES) {
    const employeeId = await readEmployeeId({ db, username });
    await insertRole({ db, id: roleId, name: `Receipts of ${username}` });
    await resetRolePermissions({ db, roleId, permissions });
    await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", employeeId).execute();
    await db.updateTable("employees").set({ role_id: roleId }).where("id", "=", employeeId).execute();
  }

  for (const { username } of ACTORS) {
    const employeeId = await readEmployeeId({ db, username });
    const cookies = await logInCookies({ app, username });
    employeeIds.set(username, employeeId);
    cookieJars.set(username, cookies);
  }
});

afterAll(async () => {
  await seeded.close();
});

describe.each(ACTORS)("receipts called by $actor", ({ username, refusals }) => {
  beforeEach(async () => {
    await seeded.db.deleteFrom("receipts").execute();
  });

  test.each(CALLS)("$fn on a receipt made by another employee", async ({ fn, need, toPayload, toOutcome }) => {
    const { app, db } = seeded;
    const creatorId = toEmployeeId(username === "owner" ? "cashier" : "owner");
    const ids = { actorId: toEmployeeId(username), creatorId, receiptId: nextId(), photoId: nextId(), newPhotoId: nextId() };
    await insertReceiptPhoto({ db, id: ids.photoId, uploadedBy: creatorId });
    await insertReceiptPhoto({ db, id: ids.newPhotoId, uploadedBy: creatorId });
    await insertReceipt({ db, id: ids.receiptId, fileId: ids.photoId, createdBy: creatorId });

    const response = await postRpc({ app, cookies: toCookiesOf(username), fn, payload: toPayload(ids) });

    const stored = await readReceipts();
    const refusal = refusals[need];
    const expected = refusal === undefined ? toOutcome(ids) : { body: refusal, stored: toUnchanged(ids) };

    expect(response.statusCode).toBe(refusal === undefined ? 200 : 403);
    expect(response.json()).toMatchObject(expected.body);
    expect(stored).toMatchObject(expected.stored);
  });
});

describe("the photo of a receipt", () => {
  const PHOTO_ID = toId(161);
  const CASHIER_PHOTO_ID = toId(162);

  beforeAll(async () => {
    const { db, filesDir } = seeded;
    const ownerId = toEmployeeId("owner");
    await db.deleteFrom("receipts").execute();
    await insertFileObject({ db, id: PHOTO_ID, uploadedBy: null, size: PNG_BYTES.length });
    await insertFile({ db, id: PHOTO_ID, uploadedBy: ownerId, size: PNG_BYTES.length });
    await insertFileObject({ db, id: CASHIER_PHOTO_ID, uploadedBy: toEmployeeId("cashier"), size: PNG_BYTES.length });
    await insertFile({ db, id: CASHIER_PHOTO_ID, uploadedBy: toEmployeeId("cashier"), size: PNG_BYTES.length });

    for (const id of [PHOTO_ID, CASHIER_PHOTO_ID]) {
      await writeStoredFile({ filesDir, id, bytes: PNG_BYTES });
      await insertReceipt({ db, id, fileId: id, createdBy: ownerId });
    }
  });

  test.each(ACTORS)("is open to $actor only with receipts.view", async ({ username, refusals }) => {
    const response = await openPhoto({ username, id: PHOTO_ID });

    if (refusals.view === undefined) {
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.rawPayload.equals(PNG_BYTES)).toBe(true);
    } else {
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual(NOT_FOUND);
    }
  });

  test("is open to the employee who uploaded it, without any receipts permission", async () => {
    const response = await openPhoto({ username: "cashier", id: CASHIER_PHOTO_ID });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.equals(PNG_BYTES)).toBe(true);
  });
});
