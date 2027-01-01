import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { drawerBreakdown } from "../../../../domain/drawer/drawerBreakdown.ts";
import { selectDrawerSessions } from "../../../../domain/drawer/selectDrawerSessions.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const AT = "2026-01-01T00:00:00Z";

const PARTS = {
  walkIn: 2_000_000,
  deposit: 300_000,
  payment: 40_000,
  remitted: 5000,
  expense: 600,
  depositRefund: 70,
  voidRefund: 8,
};

const BREAKDOWN = {
  opening: 10_000_000,
  cashWalkIns: 2_000_000,
  cashDeposits: 300_000,
  cashPayments: 40_000,
  riderRemittances: 5000,
  drawerExpenses: 600,
  depositRefunds: 70,
  voidRefunds: 8,
  expected: 12_344_322,
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let cashierId: string;
const customerId = randomUUID();
const categoryId = randomUUID();
const voidId = randomUUID();

const addSale = ({
  sessionId,
  amount,
  type = "cash",
  voidedAt,
}: {
  sessionId: string;
  amount: number;
  type?: "cash" | "e_wallet" | "credit";
  voidedAt?: string;
}) =>
  seeded.db
    .insertInto("walk_in_sales")
    .values({ id: randomUUID(), drawer_session_id: sessionId, amount, payment_type: type, voided_at: voidedAt, created_at: AT })
    .execute();

const addDeposit = ({
  sessionId,
  amount,
  kind = "collected",
  method = "cash",
}: {
  sessionId: string;
  amount: number;
  kind?: "collected" | "refunded" | "forfeited" | "waived";
  method?: "cash" | "e_wallet" | null;
}) =>
  seeded.db
    .insertInto("deposit_entries")
    .values({
      id: randomUUID(),
      customer_id: customerId,
      container_type: "slim",
      qty: 1,
      amount,
      kind,
      method,
      created_by: cashierId,
      drawer_session_id: sessionId,
      created_at: AT,
    })
    .execute();

const addPayment = ({ sessionId, amount, method = "cash", voidedAt }: { sessionId: string; amount: number; method?: "cash" | "e_wallet"; voidedAt?: string }) =>
  seeded.db
    .insertInto("payments")
    .values({
      id: randomUUID(),
      customer_id: customerId,
      amount,
      collected_by: cashierId,
      source: "drawer",
      drawer_session_id: sessionId,
      method,
      voided_at: voidedAt,
      created_at: AT,
    })
    .execute();

const addTrip = ({ sessionId, remitted }: { sessionId: string; remitted: number | null }) =>
  seeded.db
    .insertInto("trips")
    .values({
      id: randomUUID(),
      rider_id: cashierId,
      created_by: cashierId,
      status: "returning",
      loaded_at: AT,
      cash_remitted: remitted,
      received_drawer_session_id: sessionId,
      created_at: AT,
    })
    .execute();

const addExpense = ({
  sessionId,
  amount,
  source = "drawer",
  deletedAt,
}: {
  sessionId: string;
  amount: number;
  source?: "drawer" | "owner";
  deletedAt?: string;
}) => insertExpense({ db: seeded.db, id: randomUUID(), categoryId, paidBy: cashierId, amount, source, drawerSessionId: sessionId, deletedAt });

const addVoidRefund = ({ sessionId, amount, method = "cash" }: { sessionId: string; amount: number; method?: "cash" | "e_wallet" }) =>
  seeded.db
    .insertInto("void_refunds")
    .values({ id: randomUUID(), void_id: voidId, amount, method, drawer_session_id: sessionId, created_by: cashierId, created_at: AT })
    .execute();

const openSessionWithParts = async ({ openingCash, parts }: { openingCash: number; parts: typeof PARTS }) => {
  const sessionId = randomUUID();
  await insertDrawerSession({ db: seeded.db, id: sessionId, cashierId, openingCash });
  await addSale({ sessionId, amount: parts.walkIn });
  await addDeposit({ sessionId, amount: parts.deposit });
  await addPayment({ sessionId, amount: parts.payment });
  await addTrip({ sessionId, remitted: parts.remitted });
  await addExpense({ sessionId, amount: parts.expense });
  await addDeposit({ sessionId, amount: parts.depositRefund, kind: "refunded" });
  await addVoidRefund({ sessionId, amount: parts.voidRefund });

  return sessionId;
};

const readBreakdown = (sessionId: string) =>
  seeded.db
    .selectFrom(drawerBreakdown(sql.val(sessionId)).as("b"))
    .selectAll()
    .executeTakeFirstOrThrow();

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  await insertCustomer({ db, id: customerId });
  await insertExpenseCategory({ db, id: categoryId, name: "Breakdown category" });

  await db
    .insertInto("voids")
    .values({
      id: voidId,
      ref_type: "walk_in_sale",
      ref_id: randomUUID(),
      reason: "Test",
      requested_by: cashierId,
      status: "approved",
      amount: 1,
      created_at: AT,
    })
    .execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("each of the eight parts counts once with its own sign", async () => {
  const sessionId = await openSessionWithParts({ openingCash: BREAKDOWN.opening, parts: PARTS });

  const breakdown = await readBreakdown(sessionId);

  expect(breakdown).toEqual(BREAKDOWN);
});

test("rows that are voided, deleted or not cash do not count", async () => {
  const sessionId = await openSessionWithParts({ openingCash: BREAKDOWN.opening, parts: PARTS });
  await addSale({ sessionId, amount: 111, type: "e_wallet" });
  await addSale({ sessionId, amount: 111, type: "credit" });
  await addSale({ sessionId, amount: 111, voidedAt: AT });
  await addDeposit({ sessionId, amount: 111, method: "e_wallet" });
  await addDeposit({ sessionId, amount: 111, method: null });
  await addDeposit({ sessionId, amount: 111, kind: "forfeited" });
  await addDeposit({ sessionId, amount: 111, kind: "waived" });
  await addDeposit({ sessionId, amount: 111, kind: "refunded", method: "e_wallet" });
  await addPayment({ sessionId, amount: 111, method: "e_wallet" });
  await addPayment({ sessionId, amount: 111, voidedAt: AT });
  await addTrip({ sessionId, remitted: null });
  await addExpense({ sessionId, amount: 111, deletedAt: AT });
  await addExpense({ sessionId, amount: 111, source: "owner" });
  await addVoidRefund({ sessionId, amount: 111, method: "e_wallet" });

  const breakdown = await readBreakdown(sessionId);

  expect(breakdown).toEqual(BREAKDOWN);
});

test("rows of another session do not count", async () => {
  const sessionId = await openSessionWithParts({ openingCash: BREAKDOWN.opening, parts: PARTS });
  await openSessionWithParts({ openingCash: 999, parts: PARTS });

  const breakdown = await readBreakdown(sessionId);

  expect(breakdown).toEqual(BREAKDOWN);
});

test("sums pass the integer limit", async () => {
  const sessionId = randomUUID();
  await insertDrawerSession({ db: seeded.db, id: sessionId, cashierId, openingCash: 2_147_483_647 });
  await addSale({ sessionId, amount: 2_000_000_000 });
  await addSale({ sessionId, amount: 2_000_000_000 });

  const breakdown = await readBreakdown(sessionId);

  expect(breakdown).toMatchObject({ opening: 2_147_483_647, cashWalkIns: 4_000_000_000, expected: 6_147_483_647 });
});

test("the list join gives each session its own parts", async () => {
  const first = await openSessionWithParts({ openingCash: 1000, parts: { ...PARTS, walkIn: 5_000_000 } });
  const second = await openSessionWithParts({ openingCash: 2000, parts: PARTS });

  const rows = await seeded.db.transaction().execute((trx) => selectDrawerSessions(trx).where("s.id", "in", [first, second]).execute());

  expect(Object.fromEntries(rows.map(({ id, expectedCash }) => [id, expectedCash]))).toEqual({ [first]: 5_345_322, [second]: 2_346_322 });
});

test("an outer query aliased drawer gets each session's own parts", async () => {
  const first = await openSessionWithParts({ openingCash: 1000, parts: { ...PARTS, walkIn: 5_000_000 } });
  const second = await openSessionWithParts({ openingCash: 2000, parts: PARTS });

  const rows = await seeded.db
    .selectFrom("drawer_sessions as drawer")
    .innerJoinLateral(
      (eb) => drawerBreakdown(eb.ref("drawer.id")).as("b"),
      (join) => join.onTrue()
    )
    .select("drawer.id")
    .selectAll("b")
    .where("drawer.id", "in", [first, second])
    .execute();

  expect(rows).toHaveLength(2);

  expect(Object.fromEntries(rows.map(({ id, ...breakdown }) => [id, breakdown]))).toEqual({
    [first]: { ...BREAKDOWN, opening: 1000, cashWalkIns: 5_000_000, expected: 5_345_322 },
    [second]: { ...BREAKDOWN, opening: 2000, expected: 2_346_322 },
  });
});
