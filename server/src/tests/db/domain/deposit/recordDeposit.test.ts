import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { recordDeposit } from "../../../../domain/deposit/recordDeposit.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("one row per line with the same reference; no line, no row", async () => {
  const { db } = seeded;
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002501";
  const refId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002502";
  await insertCustomer({ db, id: customerId });

  const lines = [
    { containerType: "round", qty: 2, amount: 700 },
    { containerType: "slim", qty: 1, amount: 0 },
  ];
  const source = { customerId, kind: "waived", refType: "waiver_request", refId } as const;

  await runHandler({ db, actorId: ownerId, run: (ctx) => recordDeposit(ctx, { ...source, lines }) });
  await runHandler({ db, actorId: ownerId, run: (ctx) => recordDeposit(ctx, { ...source, lines: [] }) });

  const rows = await db
    .selectFrom("deposit_entries")
    .select(["container_type as containerType", "qty", "amount", "ref_id as refId"])
    .where("customer_id", "=", customerId)
    .orderBy("container_type")
    .execute();
  expect(rows).toEqual(lines.map((line) => ({ ...line, refId })));
});

test.each([
  { kind: "collected", method: "e_wallet" },
  { kind: "refunded", method: "cash" },
] as const)("a $kind deposit keeps its kind, method and drawer", async ({ kind, method }) => {
  const { db } = seeded;
  const now = new Date("2026-06-30T17:00:00.123Z");
  const customerId = await insertBuyer({ db });
  const drawerSessionId = randomUUID();
  await insertDrawerSession({ db, id: drawerSessionId, cashierId: ownerId, closedAt: "2026-01-02T00:00:00Z" });
  const source = { customerId, refType: "walk_in_sale", refId: randomUUID(), lines: [{ containerType: "round", qty: 1, amount: 5 }] };

  await runHandler({ db, actorId: ownerId, now, run: (ctx) => recordDeposit(ctx, { ...source, kind, method, drawerSessionId }) });

  const rows = await db
    .selectFrom("deposit_entries")
    .select(["kind", "method", "drawer_session_id", "ref_type", "created_by", "created_at"])
    .where("customer_id", "=", customerId)
    .execute();
  expect(rows).toEqual([{ kind, method, drawer_session_id: drawerSessionId, ref_type: "walk_in_sale", created_by: ownerId, created_at: now }]);
});
