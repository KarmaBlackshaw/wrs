import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { voidSnapshot } from "../../support/voidSnapshot.ts";

const ALREADY_VOIDED = { statusCode: 409, body: { code: "void.already_voided", message: "This record is already voided or has a pending void." } };

const UNKNOWN_RECORD = {
  statusCode: 422,
  body: { code: "reference.not_found", message: "The record to void doesn't exist.", details: { field: "refId" } },
};
const UNKNOWN_VOID = { statusCode: 404, body: { code: "not_found", message: "Void not found." } };

const toDecided = (status: string) => ({
  statusCode: 409,
  body: { code: "approval.not_pending", message: "This request has already been decided.", details: { status } },
});
const toInvalid = (field: string) => ({ code: "validation", message: "Some fields are invalid.", details: { field } });

const EMOJI = "\u{1F600}";

let desk: Awaited<ReturnType<typeof openVoidDesk>>;
let drawerId: string;

beforeAll(async () => {
  desk = await openVoidDesk();
  await desk.logIn("owner", "cashier");
});

beforeEach(async () => {
  await desk.reset();
  drawerId = await desk.addDrawer();
});

afterAll(async () => {
  await desk.close();
});

const addSale = (amount: number) => desk.addSale({ drawerId, amount });

const post = (body: unknown) => desk.send({ as: "cashier", fn: "create_void", payload: { body } });

const readVoids = (refId: string) =>
  desk.db
    .selectFrom("voids")
    .select(["status", "reason", "approved_by", "decided_at", "decision_reason"])
    .where("ref_id", "=", refId)
    .orderBy("status")
    .execute();

const markVoided = (saleId: string) => desk.db.updateTable("walk_in_sales").set({ voided_at: desk.now.toISOString() }).where("id", "=", saleId).execute();

const dropLimit = () => desk.db.deleteFrom("settings").where("key", "=", "void.approvalThreshold").execute();

describe("a new void", () => {
  test.each([
    { name: "an unknown sale", refType: "walk_in_sale" as const },
    { name: "an unknown delivery", refType: "delivery" as const },
  ])("of $name is refused with the field refId", async ({ refType }) => {
    const call = desk.request({ refType, refId: randomUUID() });

    await expect(call).rejects.toMatchObject(UNKNOWN_RECORD);
  });

  test("of a sale given as a delivery is refused as unknown", async () => {
    const saleId = await addSale(100);

    const call = desk.request({ refType: "delivery", refId: saleId });

    await expect(call).rejects.toMatchObject(UNKNOWN_RECORD);
  });

  test.each([
    { name: "a reason, a type and an id that are all bad", body: { reason: " ", refType: "payment", refId: "x" }, field: "reason" },
    { name: "a bad type and a bad id", body: { reason: "No", refType: "payment", refId: "x" }, field: "refType" },
    { name: "a bad id", body: { reason: "No", refType: "delivery", refId: "x" }, field: "refId" },
    { name: "the type payment", body: { reason: "No", refType: "payment", refId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000009901" }, field: "refType" },
    { name: "no type", body: { reason: "No", refId: "7a1e0c52-0b0d-4c1e-9d3a-5f0000009902" }, field: "refType" },
    { name: "no id", body: { reason: "No", refType: "walk_in_sale" }, field: "refId" },
    { name: "a body that is a text", body: "No", field: "body" },
  ])("with $name names the field $field", async ({ body, field }) => {
    const response = await post(body);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(toInvalid(field));
  });

  test.each<{ name: string; reason: unknown }>([
    { name: "missing", reason: undefined },
    { name: "null", reason: null },
    { name: "a number", reason: 5 },
    { name: "empty", reason: "" },
    { name: "only spaces", reason: "  \u00a0\u3000 " },
    { name: "256 characters", reason: "a".repeat(256) },
    { name: "256 emoji", reason: EMOJI.repeat(256) },
  ])("with a reason that is $name is refused and writes nothing", async ({ reason }) => {
    const saleId = await addSale(100);

    const response = await post({ reason, refType: "walk_in_sale", refId: saleId });

    const rows = await readVoids(saleId);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(toInvalid("reason"));
    expect(rows).toEqual([]);
  });

  test.each([
    { name: "255 characters", reason: "a".repeat(255), stored: "a".repeat(255) },
    { name: "255 emoji", reason: EMOJI.repeat(255), stored: EMOJI.repeat(255) },
    { name: "spaces around it", reason: " \u00a0\t Wrong item\u3000\ufeff\n", stored: "Wrong item" },
  ])("with a reason of $name is saved as the old rule stores it", async ({ reason, stored }) => {
    const saleId = await addSale(100);

    const response = await post({ reason, refType: "walk_in_sale", refId: saleId });

    const rows = await readVoids(saleId);
    expect(response.statusCode).toBe(200);
    expect(rows).toEqual([expect.objectContaining({ reason: stored, status: "approved" })]);
  });

  test("of a voided record is refused", async () => {
    const saleId = await desk.addSale({ drawerId, amount: 100, voidedAt: desk.now.toISOString() });

    const call = desk.request({ refType: "walk_in_sale", refId: saleId });

    await expect(call).rejects.toMatchObject(ALREADY_VOIDED);
    const rows = await readVoids(saleId);
    expect(rows).toEqual([]);
  });

  test("of a record that a void already applied is refused", async () => {
    const saleId = await addSale(100);
    await desk.request({ refType: "walk_in_sale", refId: saleId });

    const call = desk.request({ refType: "walk_in_sale", refId: saleId });

    await expect(call).rejects.toMatchObject(ALREADY_VOIDED);
    const rows = await readVoids(saleId);
    expect(rows).toHaveLength(1);
  });

  test("of a record with a pending void is refused and adds no row", async () => {
    const saleId = await addSale(desk.limit);
    await desk.request({ refType: "walk_in_sale", refId: saleId });

    const call = desk.request({ refType: "walk_in_sale", refId: saleId });

    await expect(call).rejects.toMatchObject(ALREADY_VOIDED);
    const rows = await readVoids(saleId);
    expect(rows).toHaveLength(1);
  });

  test("after a rejected void of the same record is taken again", async () => {
    const saleId = await addSale(desk.limit);
    const first = await desk.request({ refType: "walk_in_sale", refId: saleId });
    await desk.reject(first.id);

    const second = await desk.request({ refType: "walk_in_sale", refId: saleId });

    const rows = await readVoids(saleId);
    expect(second.status).toBe("pending");
    expect(rows.map(({ status }) => status)).toEqual(["pending", "rejected"]);
  });

  test("checks the record before the limit: a voided record and a record with a pending void without a limit", async () => {
    const voidedId = await addSale(100);
    await markVoided(voidedId);
    const pendingId = await addSale(desk.limit);
    await desk.request({ refType: "walk_in_sale", refId: pendingId });
    await dropLimit();

    const voided = desk.request({ refType: "walk_in_sale", refId: voidedId });
    await expect(voided).rejects.toMatchObject(ALREADY_VOIDED);

    const pending = desk.request({ refType: "walk_in_sale", refId: pendingId });
    await expect(pending).rejects.toMatchObject(ALREADY_VOIDED);

    const unknown = desk.request({ refType: "walk_in_sale", refId: randomUUID() });
    await expect(unknown).rejects.toMatchObject(UNKNOWN_RECORD);
  });
});

describe.each([
  { name: "approve", decide: (id: string | null) => desk.approve(id) },
  { name: "reject", decide: (id: string | null) => desk.reject(id) },
])("$name", ({ decide }) => {
  test.each([
    { name: "an unknown id", id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000009999" },
    { name: "no id", id: null },
  ])("of $name says the void is not found", async ({ id }) => {
    await expect(decide(id)).rejects.toMatchObject(UNKNOWN_VOID);
  });

  test("of an approved void says it is decided although its record is voided", async () => {
    const saleId = await addSale(desk.limit);
    const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
    await desk.approve(pending.id);

    await expect(decide(pending.id)).rejects.toMatchObject(toDecided("approved"));
  });

  test("of a rejected void says it is decided", async () => {
    const saleId = await addSale(desk.limit);
    const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
    await desk.reject(pending.id);

    await expect(decide(pending.id)).rejects.toMatchObject(toDecided("rejected"));
  });
});

test("the approval of a void whose record was voided meanwhile is refused and stays pending", async () => {
  const saleId = await addSale(desk.limit);
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
  await markVoided(saleId);

  const call = desk.approve(pending.id);

  await expect(call).rejects.toMatchObject(ALREADY_VOIDED);
  const rows = await readVoids(saleId);
  expect(rows).toEqual([expect.objectContaining({ status: "pending", approved_by: null, decided_at: null })]);
});

test("the rejection of a void whose record was voided meanwhile goes through", async () => {
  const saleId = await addSale(desk.limit);
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
  await markVoided(saleId);

  const result = await desk.reject(pending.id);

  expect(result.status).toBe("rejected");
});

test("a rejection saves who, when and why and writes nothing else", async () => {
  const { db, ids, decidedAt } = desk;
  const saleId = await addSale(desk.limit);
  const otherId = await addSale(desk.limit);
  const pending = await desk.request({ refType: "walk_in_sale", refId: saleId });
  await desk.request({ refType: "walk_in_sale", refId: otherId });
  const before = await voidSnapshot(db);

  const result = await desk.reject(pending.id);

  const after = await voidSnapshot(db);
  const rows = await readVoids(saleId);
  const otherRows = await readVoids(otherId);

  expect(result).toMatchObject({
    status: "rejected",
    approvedById: ids.owner,
    approvedByName: "Demo Owner",
    decidedAt: decidedAt.toISOString(),
    decisionReason: "Not a mistake",
    refund: null,
  });

  expect(rows).toEqual([{ status: "rejected", reason: "Wrong item", approved_by: ids.owner, decided_at: decidedAt, decision_reason: "Not a mistake" }]);
  expect(otherRows).toEqual([expect.objectContaining({ status: "pending", decision_reason: null })]);
  expect(after).toEqual(before);
});

test.each([
  { name: "a blank reason", body: { reason: "  " }, field: "reason" },
  { name: "a long reason", body: { reason: "a".repeat(256) }, field: "reason" },
  { name: "a body that is a text", body: "No", field: "body" },
])("a rejection with $name and an unknown id is refused for the body first", async ({ body, field }) => {
  const response = await desk.send({ as: "owner", fn: "reject_void", payload: { id: randomUUID(), body } });

  expect(response.statusCode).toBe(400);
  expect(response.json()).toEqual(toInvalid(field));
});
