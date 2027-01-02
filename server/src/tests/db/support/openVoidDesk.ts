import { randomUUID } from "node:crypto";
import type { TLocationKind, TMovementType } from "@wrs/contract/container";
import type { TDepositKind } from "@wrs/contract/deposit";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { TPaymentType } from "@wrs/contract/sale";
import type { TTripStatus } from "@wrs/contract/trip";
import type { TVoidRefType } from "@wrs/contract/void";
import { sql } from "kysely";
import { customerBalances } from "../../../domain/customer/customerBalances.ts";
import { drawerBreakdown } from "../../../domain/drawer/drawerBreakdown.ts";
import { tripCash } from "../../../domain/trip/tripCash.ts";
import { applyVoid } from "../../../domain/void/applyVoid.ts";
import { rejectVoid } from "../../../domain/void/rejectVoid.ts";
import { requestVoid } from "../../../domain/void/requestVoid.ts";
import { insertBuyer } from "./insertBuyer.ts";
import { insertConsumable } from "./insertConsumable.ts";
import { insertDrawerSession } from "./insertDrawerSession.ts";
import { insertSetting } from "./insertSetting.ts";
import { insertTrip } from "./insertTrip.ts";
import { openTripDesk, type TTripUser } from "./openTripDesk.ts";
import { runHandler } from "./runHandler.ts";

const NOW = new Date("2026-06-15T04:00:00.123Z");
const DECIDED_AT = new Date("2026-06-15T05:30:00.456Z");
const RECORDED_AT = "2026-06-15T02:00:00.000Z";
const CLOSED_AT = "2026-06-14T00:00:00.000Z";
const LIMIT = 40_000;

type TRequestOptions = { refType: TVoidRefType; refId: string; as?: TTripUser; isThresholdBypassed?: boolean; now?: Date };

type TDrawerOptions = { cashier?: TTripUser; openedAt?: string; openingCash?: number; isClosed?: boolean; id?: string };

type TSaleOptions = { drawerId: string; amount: number; paymentType?: TPaymentType; customerId?: string; voidedAt?: string };

type TDepositOptions = {
  customerId: string;
  refType: TVoidRefType;
  refId: string;
  amount: number;
  qty?: number;
  containerType?: string;
  kind?: TDepositKind;
  method?: TPaymentMethod;
  tripId?: string;
  drawerSessionId?: string;
};

type TMovementOptions = {
  refType: TVoidRefType;
  refId: string;
  type: TMovementType;
  from: TLocationKind;
  to: TLocationKind;
  qty: number;
  containerType?: string;
  isFull?: boolean;
  riderId?: string;
  customerId?: string;
};

export const openVoidDesk = async () => {
  const desk = await openTripDesk();
  const { db, ids } = desk;

  const capId = randomUUID();
  const labelId = randomUUID();
  await insertConsumable({ db, id: capId, name: "Void cap" });
  await insertConsumable({ db, id: labelId, name: "Void label" });

  const reset = async () => {
    await db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("closed_at", "is", null).execute();
    await db.deleteFrom("settings").where("key", "=", "void.approvalThreshold").execute();
    await insertSetting({ db, key: "void.approvalThreshold", value: LIMIT });
  };

  const addCustomer = async () => {
    const id = await insertBuyer({ db });
    await db.updateTable("customers").set({ first_name: "Lita", last_name: "Ramos" }).where("id", "=", id).execute();

    return id;
  };

  const addDrawer = async ({
    cashier = "cashier",
    openedAt = "2026-06-15T00:00:00.000Z",
    openingCash,
    isClosed = false,
    id = randomUUID(),
  }: TDrawerOptions = {}) => {
    const closedAt = isClosed ? CLOSED_AT : undefined;
    await insertDrawerSession({ db, id, cashierId: ids[cashier], openedAt, openingCash, closedAt });

    return id;
  };

  const closeDrawer = async (id: string) => {
    await db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("id", "=", id).execute();
  };

  const addTrip = async ({ status = "open", receivedDrawerId }: { status?: TTripStatus; receivedDrawerId?: string } = {}) => {
    const id = await insertTrip({ db, riderId: ids.rider1, status, drawerSessionId: receivedDrawerId });

    return id;
  };

  const addSale = async ({ drawerId, amount, paymentType = "cash", customerId, voidedAt }: TSaleOptions) => {
    const id = randomUUID();

    await db
      .insertInto("walk_in_sales")
      .values({
        id,
        drawer_session_id: drawerId,
        customer_id: customerId,
        amount,
        payment_type: paymentType,
        created_at: RECORDED_AT,
        voided_at: voidedAt,
      })
      .execute();

    return id;
  };

  const addDeposit = async (options: TDepositOptions) => {
    const { customerId, refType, refId, amount, qty = 1, containerType = "round", kind = "collected", method, tripId, drawerSessionId } = options;

    await db
      .insertInto("deposit_entries")
      .values({
        id: randomUUID(),
        customer_id: customerId,
        container_type: containerType,
        qty,
        amount,
        kind,
        method,
        trip_id: tripId,
        drawer_session_id: drawerSessionId,
        ref_type: refType,
        ref_id: refId,
        created_by: ids.owner,
        created_at: RECORDED_AT,
      })
      .execute();
  };

  const addMovement = async (options: TMovementOptions) => {
    const { refType, refId, type, from, to, qty, containerType = "round", isFull = false, riderId, customerId } = options;

    await db
      .insertInto("container_movements")
      .values({
        id: randomUUID(),
        type,
        container_type: containerType,
        qty,
        full: isFull,
        from_location: from,
        to_location: to,
        rider_id: riderId,
        customer_id: customerId,
        reason: "Original note",
        ref_type: refType,
        ref_id: refId,
        created_by: ids.cashier,
        created_at: RECORDED_AT,
      })
      .execute();
  };

  const request = ({ refType, refId, as = "cashier", isThresholdBypassed, now = NOW }: TRequestOptions) =>
    runHandler({
      db,
      actorId: ids[as],
      now,
      run: (ctx) => requestVoid(ctx, { refType, refId, reason: "Wrong item", isThresholdBypassed }),
    });

  const approve = (id: string | null) => runHandler({ db, actorId: ids.owner, now: DECIDED_AT, run: (ctx) => applyVoid(ctx, { id }) });

  const reject = (id: string | null) =>
    runHandler({ db, actorId: ids.owner, now: DECIDED_AT, run: (ctx) => rejectVoid(ctx, { id, body: { reason: "Not a mistake" } }) });

  const expectedCash = async (sessionId: string) => {
    const { expected } = await db
      .selectFrom(drawerBreakdown(sql.val(sessionId)).as("b"))
      .select("b.expected")
      .executeTakeFirstOrThrow();

    return expected;
  };

  const expectedTripCash = async (tripId: string) => {
    const { expected } = await db
      .selectFrom(tripCash(sql.val(tripId)).as("t"))
      .select("t.expected")
      .executeTakeFirstOrThrow();

    return expected;
  };

  const creditBalance = async (customerId: string) => {
    const row = await db.selectFrom(customerBalances().as("b")).select("b.creditBalance").where("b.customerId", "=", customerId).executeTakeFirstOrThrow();

    return row.creditBalance;
  };

  return {
    ...desk,
    now: NOW,
    decidedAt: DECIDED_AT,
    limit: LIMIT,
    capId,
    labelId,
    reset,
    addCustomer,
    addDrawer,
    closeDrawer,
    addTrip,
    addSale,
    addDeposit,
    addMovement,
    request,
    approve,
    reject,
    expectedCash,
    expectedTripCash,
    creditBalance,
  };
};
