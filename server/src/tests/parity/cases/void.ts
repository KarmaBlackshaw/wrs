import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_CASHIER } from "./support/asCashier.ts";
import { AS_OTHER_CASHIER } from "./support/asOtherCashier.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toCounterSaleStatement, type TCounterSaleSetup } from "./support/toCounterSaleStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDeliveryId } from "./support/toDeliveryId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement, type TDeliverySetup } from "./support/toDeliveryStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toMoneyCall } from "./support/toMoneyCall.ts";
import { toPaymentBody } from "./support/toPaymentBody.ts";
import { toPaymentId } from "./support/toPaymentId.ts";
import { toPaymentStatement } from "./support/toPaymentStatement.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";
import { toSaleId } from "./support/toSaleId.ts";
import { toSaleLineStatement } from "./support/toSaleLineStatement.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";
import { toStationStockStatement } from "./support/toStationStockStatement.ts";
import { toStockEntryStatement } from "./support/toStockEntryStatement.ts";
import { toStockProductId } from "./support/toStockProductId.ts";
import { toTripId } from "./support/toTripId.ts";
import { toTripStatements } from "./support/toTripStatements.ts";
import { toVoidDepositStatement, type TVoidDepositSetup } from "./support/toVoidDepositStatement.ts";
import { toVoidId } from "./support/toVoidId.ts";
import { toVoidMovementStatement, type TVoidMovementSetup } from "./support/toVoidMovementStatement.ts";
import { toVoidRefundStatement } from "./support/toVoidRefundStatement.ts";
import { toVoidStatement, type TVoidSetup } from "./support/toVoidStatement.ts";
import { VOID_SHELF } from "./support/voidShelf.ts";

type TActor = { actorId: string; workspace: string };
type TCaseOptions = { setup?: readonly string[]; actor?: TActor; now?: string };
type TTripStatus = "open" | "returning" | "returned" | "reconciled";

const ONE_MS_LATER = "2026-06-15T04:00:00.001Z";
const LATER_PAST = "2026-03-01T00:00:00.000Z";
const ASTRAL = "\u{1D538}";

const SALE_ID = toSaleId(1);
const DELIVERY_ID = toDeliveryId(1);
const PAYMENT_ID = toPaymentId(1);
const UNKNOWN_SALE_ID = toSaleId(999);
const VOID_ID = toVoidId(1);
const UNKNOWN_VOID_ID = toVoidId(999);

const AS_HOLDER_OWNER = { actorId: WASHER_ID, workspace: "owner" };
const AS_HOLDER_CASHIER = { actorId: WASHER_ID, workspace: "cashier" };

const closeDrawers = (...numbers: readonly number[]) =>
  numbers.map((n) => `update public.drawer_sessions set closed_at = '${SETUP_TIME}' where id = '${toDrawerSessionId(n)}'`);

const CLOSE_ALL = closeDrawers(1, 2);

const toLimitStatements = (value: number, effectiveFrom = SETUP_TIME) => [
  "delete from public.settings where key = 'void.approvalThreshold'",
  toSettingStatement({ key: "void.approvalThreshold", value, effectiveFrom }),
];

const ADD_LIMIT = (value: number, effectiveFrom: string) => toSettingStatement({ key: "void.approvalThreshold", value, effectiveFrom });
const CLEAR_LIMIT = "delete from public.settings where key = 'void.approvalThreshold'";

const toSale = (changes: Partial<TCounterSaleSetup> = {}) => toCounterSaleStatement({ n: 1, ...changes });

const SALE_LINES = [
  toSaleLineStatement({ sale: 1, productId: toStockProductId(1), qty: 3 }),
  toSaleLineStatement({ sale: 1, productId: toStockProductId(2), qty: 2 }),
];

const toSaleMovement = (changes: Omit<TVoidMovementSetup, "refType" | "refId"> & { refType?: string; refId?: string }) =>
  toVoidMovementStatement({ refType: "walk_in_sale", refId: SALE_ID, ...changes });

const toLent = (n: number, qty: number, customer = 1) =>
  toSaleMovement({ n, qty, type: "to_customer", from: "station", to: "customer", customerId: toCustomerId(customer) });

const SALE_MOVEMENTS = [
  toLent(1, 4),
  toSaleMovement({
    n: 2,
    qty: 1,
    type: "returned",
    from: "customer",
    to: "station",
    containerType: "slim",
    isFull: false,
    customerId: toCustomerId(1),
  }),
  toSaleMovement({ n: 3, qty: 2, type: "filled", from: "station", to: "station" }),
  toSaleMovement({ n: 4, qty: 7, type: "to_customer", from: "station", to: "customer", customerId: toCustomerId(1), refId: toSaleId(2) }),
  toSaleMovement({ n: 5, qty: 6, type: "to_customer", from: "station", to: "customer", customerId: toCustomerId(1), refType: "delivery" }),
];

const toUsage = (n: number, consumable: number, qty: number, { refType = "walk_in_sale", refId = SALE_ID } = {}) =>
  toStockEntryStatement({ n, consumable, qty, kind: "usage", refType, refId });

const SALE_STOCK = [
  toUsage(1, 1, -1.125),
  toUsage(2, 2, -0.335),
  toUsage(3, 1, -2.004),
  toStockEntryStatement({ n: 4, consumable: 1, qty: 100 }),
  toUsage(5, 1, -9.5, { refId: toSaleId(2) }),
  toUsage(6, 2, -8.25, { refType: "delivery" }),
];

const toDeposit = (changes: Omit<TVoidDepositSetup, "refType" | "refId"> & { refType?: string; refId?: string }) =>
  toVoidDepositStatement({ refType: "walk_in_sale", refId: SALE_ID, ...changes });

const toSaleDeposits = (drawer: number) => [
  toDeposit({ n: 1, qty: 2, amount: 4001, drawer }),
  toDeposit({ n: 2, qty: 3, amount: 1502, containerType: "slim", method: "e_wallet", drawer }),
  toDeposit({ n: 3, qty: 1, amount: 703, kind: "waived", drawer }),
  toDeposit({ n: 4, qty: 1, amount: 204, kind: "refunded", drawer }),
  toDeposit({ n: 5, qty: 1, amount: 55, kind: "forfeited", drawer }),
  toDeposit({ n: 6, qty: 4, amount: 8008, refId: toSaleId(2), drawer }),
  toDeposit({ n: 7, qty: 5, amount: 909, refType: "delivery", drawer }),
];

const OTHER_SALE = toCounterSaleStatement({ n: 2, amount: 9300 });

const toSaleGoods = (changes: Partial<TCounterSaleSetup> = {}) => [
  toSale(changes),
  OTHER_SALE,
  ...SALE_LINES,
  ...SALE_MOVEMENTS,
  ...SALE_STOCK,
  ...toSaleDeposits(changes.drawer ?? 3),
];

const toTrip = (status: TTripStatus, sessionDrawer?: number) =>
  toTripStatements({
    n: 1,
    status,
    sessionId: sessionDrawer === undefined ? undefined : toDrawerSessionId(sessionDrawer),
    lines: [{ product: 1, loaded: 5 }],
  });

const toDelivery = (changes: Partial<TDeliverySetup> = {}) =>
  toDeliveryStatement({ n: 1, customer: 1, at: SETUP_TIME, amount: 8200, type: "cash", ...changes });

const DELIVERY_LINES = [
  toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(1), qty: 1 }),
  toDeliveryLineStatement({ delivery: 1, productId: toStockProductId(2), qty: 5 }),
];

const toRiderMovement = (changes: Omit<TVoidMovementSetup, "refType" | "refId" | "riderId" | "customerId">) =>
  toVoidMovementStatement({ refType: "delivery", refId: DELIVERY_ID, riderId: RIDER_ID, customerId: toCustomerId(1), ...changes });

const DELIVERY_MOVEMENTS = [
  toRiderMovement({ n: 11, qty: 5, type: "to_customer", from: "rider", to: "customer" }),
  toRiderMovement({ n: 12, qty: 2, type: "collected", from: "customer", to: "rider", isFull: false }),
  toRiderMovement({ n: 13, qty: 3, type: "returned", from: "customer", to: "rider", containerType: "slim", isFull: false }),
  toRiderMovement({ n: 14, qty: 6, type: "filled", from: "station", to: "rider" }),
];

const DELIVERY_DEPOSITS = [
  toDeposit({ n: 11, qty: 2, amount: 4003, refType: "delivery", refId: DELIVERY_ID, tripId: toTripId(1) }),
  toDeposit({ n: 12, qty: 3, amount: 1504, refType: "delivery", refId: DELIVERY_ID, containerType: "slim", method: "e_wallet", tripId: toTripId(1) }),
];

const toDeliveryGoods = (status: TTripStatus, { sessionDrawer, ...delivery }: Partial<TDeliverySetup> & { sessionDrawer?: number } = {}) => [
  ...toTrip(status, sessionDrawer),
  toDelivery(delivery),
  toDelivery({ n: 2, amount: 8300 }),
  ...DELIVERY_LINES,
  ...DELIVERY_MOVEMENTS,
  toUsage(11, 2, -0.875, { refType: "delivery", refId: DELIVERY_ID }),
  ...DELIVERY_DEPOSITS,
];

const toPayment = (changes: Partial<Parameters<typeof toPaymentStatement>[0]> = {}) =>
  toPaymentStatement({ n: 1, amount: 7300, source: "drawer", drawerSessionId: toDrawerSessionId(3), ...changes });

const toTripPayment = (changes: Partial<Parameters<typeof toPaymentStatement>[0]> = {}) =>
  toPayment({ source: "trip", tripId: toTripId(1), drawerSessionId: undefined, collectedBy: RIDER_ID, ...changes });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = COUNTER_NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup: [...VOID_SHELF, ...setup],
  now,
  ...actor,
});

const toBody = (refType: string, refId: TJson, reason: TJson = "Wrong item"): TJsonObject => ({ refType, refId, reason });
const SALE_BODY = toBody("walk_in_sale", SALE_ID);
const DELIVERY_BODY = toBody("delivery", DELIVERY_ID);

const toCreateCase = (name: string, body: TJson, { actor = AS_CASHIER, ...options }: TCaseOptions = {}) => toCase(name, { body }, { ...options, actor });

const toSaleCase = (name: string, options: TCaseOptions = {}) => toCreateCase(name, SALE_BODY, { setup: toSaleGoods(), ...options });

const toDeliveryCase = (name: string, setup: readonly string[], options: TCaseOptions = {}) => toCreateCase(name, DELIVERY_BODY, { setup, ...options });

const LIMIT_CASES = [
  toSaleCase("one centavo below the limit", { setup: [...toLimitStatements(9101), ...toSaleGoods()] }),
  toSaleCase("exactly at the limit", { setup: [...toLimitStatements(9100), ...toSaleGoods()] }),
  toSaleCase("one centavo above the limit", { setup: [...toLimitStatements(9099), ...toSaleGoods()] }),
  toSaleCase("a lower limit that starts at exactly this moment", { setup: [ADD_LIMIT(9000, COUNTER_NOW), ...toSaleGoods()] }),
  toSaleCase("a lower limit that starts one millisecond later", { setup: [ADD_LIMIT(9000, ONE_MS_LATER), ...toSaleGoods()] }),
  toSaleCase("the newest of two earlier limits", { setup: [ADD_LIMIT(9000, LATER_PAST), ...toSaleGoods()] }),
  toSaleCase("a limit of zero and an amount of zero", { setup: [...toLimitStatements(0), ...toSaleGoods({ amount: 0 })] }),
  toSaleCase("no limit is set", { setup: [CLEAR_LIMIT, ...toSaleGoods()] }),
  toSaleCase("the only limit starts later", { setup: [...toLimitStatements(50_000, ONE_MS_LATER), ...toSaleGoods()] }),
  toSaleCase("a voided sale and no limit", { setup: [CLEAR_LIMIT, ...toSaleGoods({ isVoided: true })] }),
  toSaleCase("a pending void and no limit", { setup: [CLEAR_LIMIT, ...toSaleGoods(), toVoidStatement({ n: 1, refId: SALE_ID })] }),
  toCreateCase("an unknown sale and no limit", toBody("walk_in_sale", UNKNOWN_SALE_ID), { setup: [CLEAR_LIMIT] }),
];

const SECOND_CASHIER_DRAWER = toDrawerSessionStatement({ n: 6, openedAt: "2026-06-15T01:00:00.000Z" });
const TIED_DRAWERS = [5, 4].map((n) => toDrawerSessionStatement({ n, cashierId: UNKNOWN_ID, openedAt: "2026-06-15T03:00:00.000Z" }));
const HOLDER_COUNTER = toHolderStatements(["sales.counter"]);

const DRAWER_CASES = [
  toSaleCase("the drawer of the requester before a newer one of someone else"),
  toSaleCase("the newest drawer when the requester has none", { actor: AS_HOLDER_CASHIER, setup: [...HOLDER_COUNTER, ...toSaleGoods()] }),
  toSaleCase("the lower id of two drawers opened at once", {
    actor: AS_HOLDER_CASHIER,
    setup: [...HOLDER_COUNTER, ...TIED_DRAWERS, ...toSaleGoods()],
  }),
  toSaleCase("the newest of two drawers of the requester", { setup: [SECOND_CASHIER_DRAWER, ...toSaleGoods()] }),
  toSaleCase("every drawer is closed", { setup: [...toSaleGoods(), ...CLOSE_ALL] }),
  toSaleCase("the drawer of the sale is open and belongs to someone else", { setup: toSaleGoods({ drawer: 2 }) }),
  toSaleCase("an e-wallet sale in an open drawer", { setup: toSaleGoods({ drawer: 1, type: "e_wallet" }) }),
  toSaleCase("an e-wallet sale in a closed drawer", { setup: toSaleGoods({ type: "e_wallet" }) }),
  toSaleCase("a credit sale in a closed drawer", { setup: toSaleGoods({ type: "credit" }) }),
  toSaleCase("a sale of zero in a closed drawer", { setup: toSaleGoods({ amount: 0 }) }),
  toSaleCase("a deposit from its own open drawer and money from another", { setup: [toSale(), toDeposit({ n: 1, qty: 2, amount: 4001, drawer: 2 })] }),
  toSaleCase("a deposit in a closed drawer of an open sale", { setup: [toSale({ drawer: 1 }), toDeposit({ n: 1, qty: 2, amount: 4001, drawer: 3 })] }),
  toSaleCase("two cash deposits from two drawers", {
    setup: [toSale(), toDeposit({ n: 1, qty: 2, amount: 4001, drawer: 2 }), toDeposit({ n: 2, qty: 1, amount: 609, containerType: "slim", drawer: 3 })],
  }),
  toSaleCase("an e-wallet deposit and an e-wallet sale in an open drawer", {
    setup: [toSale({ drawer: 1, type: "e_wallet" }), toDeposit({ n: 1, qty: 3, amount: 1502, method: "e_wallet", drawer: 1 })],
  }),
];

const CAPITAL_ID_BODY = toBody("walk_in_sale", SALE_ID.toUpperCase());

const DELIVERY_CASES = [
  toDeliveryCase("a delivery on an open trip", toDeliveryGoods("open")),
  toDeliveryCase("a delivery on a returning trip", toDeliveryGoods("returning")),
  toDeliveryCase("a delivery on a trip received into a closed drawer", toDeliveryGoods("returned", { sessionDrawer: 3 })),
  toDeliveryCase("a delivery on a reconciled trip", toDeliveryGoods("reconciled", { sessionDrawer: 3 })),
  toDeliveryCase("a delivery on a trip received into the open drawer of someone else", toDeliveryGoods("returned", { sessionDrawer: 2 })),
  toDeliveryCase("a delivery on a trip received with no cash", toDeliveryGoods("returned")),
  toDeliveryCase("an e-wallet delivery on a received trip", toDeliveryGoods("returned", { sessionDrawer: 3, type: "e_wallet" })),
  toDeliveryCase("a credit delivery on a received trip", toDeliveryGoods("returned", { sessionDrawer: 3, type: "credit" })),
  toDeliveryCase("a delivery of zero on a received trip", toDeliveryGoods("returned", { sessionDrawer: 3, amount: 0 })),
  toDeliveryCase("a delivery on a received trip and every drawer closed", [...toDeliveryGoods("returned", { sessionDrawer: 3 }), ...CLOSE_ALL]),
  toDeliveryCase("a pending void of a delivery", toDeliveryGoods("returned", { sessionDrawer: 3, amount: 61_200 })),
];

const NAMED_LINES = [
  toSaleLineStatement({ sale: 1, productId: toStockProductId(4), qty: 8 }),
  toSaleLineStatement({ sale: 1, productId: toStockProductId(3), qty: 9 }),
  ...SALE_LINES,
];

const SUMMARY_CASES = [
  toSaleCase("a walk-in sale without a customer", { setup: [toSale({ customer: null }), ...SALE_LINES, ...SALE_STOCK] }),
  toSaleCase("lines in the order of their names and then ids", { setup: [toSale({ customer: 2 }), ...NAMED_LINES] }),
  toSaleCase("a sale without lines", { setup: [toSale()] }),
];

const STORED_CASES = [
  toSaleCase("stock of a consumable that has no row", { setup: [toSale(), toUsage(1, 9, -1.5)] }),
  toSaleCase("a rejected void of the same sale", {
    setup: [...toSaleGoods(), toVoidStatement({ n: 1, refId: SALE_ID, status: "rejected", approvedBy: OWNER_ID })],
  }),
  toSaleCase("an approved void of a sale that is not voided", {
    setup: [...toSaleGoods(), toVoidStatement({ n: 1, refId: SALE_ID, status: "approved", approvedBy: OWNER_ID })],
  }),
  toSaleCase("a pending void of another record type with the same id", {
    setup: [...toSaleGoods(), toVoidStatement({ n: 1, refType: "delivery", refId: SALE_ID })],
  }),
  toSaleCase("a pending void of another sale", { setup: [...toSaleGoods(), toVoidStatement({ n: 1, refId: toSaleId(2) })] }),
];

const STATE_CASES = [
  toSaleCase("a voided sale", { setup: toSaleGoods({ isVoided: true }) }),
  toSaleCase("a sale with a pending void", { setup: [...toSaleGoods(), toVoidStatement({ n: 1, refId: SALE_ID })] }),
  toDeliveryCase("a voided delivery", toDeliveryGoods("open", { isVoided: true })),
  toDeliveryCase("a delivery with a pending void", [...toDeliveryGoods("open"), toVoidStatement({ n: 1, refType: "delivery", refId: DELIVERY_ID })]),
  toCreateCase("an unknown delivery", toBody("delivery", toDeliveryId(999)), {}),
  toCreateCase("a delivery id sent as a sale", toBody("walk_in_sale", DELIVERY_ID), { setup: toDeliveryGoods("open") }),
  toCreateCase("a sale id in capitals", CAPITAL_ID_BODY, { setup: toSaleGoods() }),
];

const toReasonCase = (name: string, reason: TJson) => toCreateCase(name, toBody("walk_in_sale", SALE_ID, reason), { setup: toSaleGoods() });
const toFieldCase = (name: string, changes: TJsonObject) => toCreateCase(name, { ...SALE_BODY, ...changes }, { setup: toSaleGoods() });

const BODY_CASES = [
  ...BAD_BODIES.map(([name, body]) => toCreateCase(name, body)),
  toCreateCase("no reason", { refType: "walk_in_sale", refId: SALE_ID }),
  toCreateCase("no reference type", { refId: SALE_ID, reason: "Wrong item" }),
  toCreateCase("no reference id", { refType: "walk_in_sale", reason: "Wrong item" }),
  toReasonCase("a null reason", null),
  toReasonCase("a number as the reason", 5),
  toReasonCase("an empty reason", ""),
  toReasonCase("a reason of spaces", "   "),
  toReasonCase("a reason with spaces around it", "\t\u00a0 Rung up twice \n"),
  toReasonCase("a reason of one character", "x"),
  toReasonCase("a reason of 255 characters", "a".repeat(255)),
  toReasonCase("a reason of 256 characters", "a".repeat(256)),
  toReasonCase("a reason of 255 characters outside the basic plane", ASTRAL.repeat(255)),
  toReasonCase("a reason of 256 characters outside the basic plane", ASTRAL.repeat(256)),
  toFieldCase("a payment as the reference type", { refType: "payment", refId: PAYMENT_ID }),
  toFieldCase("a reference type in capitals", { refType: "Delivery" }),
  toFieldCase("a null reference type", { refType: null }),
  toFieldCase("a null reference id", { refId: null }),
  toFieldCase("a number as the reference id", { refId: 5 }),
  toFieldCase("a reference id that is no uuid", { refId: "sale" }),
  toFieldCase("a bad reason and a bad reference type", { reason: "", refType: "payment" }),
  toFieldCase("a bad reference type and a bad reference id", { refType: "payment", refId: "sale" }),
  toCreateCase("an unknown sale and a bad reason", toBody("walk_in_sale", UNKNOWN_SALE_ID, "")),
  toCreateCase("without a permission and a bad body", {}, { actor: AS_HOLDER_CASHIER, setup: toHolderStatements(["trips.dispatch"]) }),
];

const toOpenSaleCase = (name: string, { actor, setup = [] }: { actor: TActor; setup?: readonly string[] }) =>
  toSaleCase(name, { actor, setup: [...toSaleGoods(), ...setup] });

const HOLDER_CREATE_CASES = ["sales.manage", "sales.counter"].flatMap((code) =>
  [AS_HOLDER_OWNER, AS_HOLDER_CASHIER].map((actor) =>
    toSaleCase(`a holder of only ${code} in the ${actor.workspace} workspace`, {
      actor,
      setup: [...toHolderStatements([code]), ...toSaleGoods()],
    })
  )
);

const CREATE_CASES = [
  ...LIMIT_CASES,
  ...DRAWER_CASES,
  ...DELIVERY_CASES,
  ...SUMMARY_CASES,
  ...STORED_CASES,
  ...STATE_CASES,
  ...BODY_CASES,
  ...toPermissionAccessCases({ permissions: ["sales.manage", "sales.counter"], call: toOpenSaleCase }),
  ...HOLDER_CREATE_CASES,
];

const toPending = (changes: Partial<TVoidSetup> = {}) => toVoidStatement({ n: 1, refId: SALE_ID, ...changes });
const PENDING_DELIVERY = toPending({ refType: "delivery", refId: DELIVERY_ID });

const PENDING_PAYMENT = [
  toPaymentStatement({ n: 2, amount: 7400, source: "drawer", drawerSessionId: toDrawerSessionId(3) }),
  toPending({ refType: "payment", refId: PAYMENT_ID }),
];

const toApproveCase = (name: string, setup: readonly string[], { id = VOID_ID, ...options }: TCaseOptions & { id?: TJson } = {}) =>
  toCase(name, { id }, { ...options, setup });

const PENDING_SALE = [...toSaleGoods(), toPending()];

const APPROVE_CASES = [
  toApproveCase("a sale while both the requester and the approver have open drawers", [
    ...PENDING_SALE,
    toVoidStatement({ n: 2, refId: SALE_ID }),
    toVoidStatement({ n: 3, refId: toSaleId(2) }),
  ]),
  toApproveCase("the requester has no open drawer", [...PENDING_SALE, ...closeDrawers(1)]),
  toApproveCase("every drawer is closed at the approval", [...PENDING_SALE, ...CLOSE_ALL]),
  toApproveCase("the owner approves the own request", [...toSaleGoods(), toPending({ requestedBy: OWNER_ID })]),
  toApproveCase("no limit is set at the approval", [CLEAR_LIMIT, ...PENDING_SALE]),
  toApproveCase("a sale below the limit of today", [...toLimitStatements(1_000_000), ...PENDING_SALE]),
  toApproveCase("the drawer of the sale closed after the request", [...toSaleGoods({ drawer: 1 }), toPending(), ...closeDrawers(1)]),
  toApproveCase("the drawer of the sale is still open", [...toSaleGoods({ drawer: 1 }), toPending()]),
  toApproveCase("the sale became a credit sale after the request", [...toSaleGoods({ type: "credit" }), toPending()]),
  toApproveCase("a delivery on a trip received after the request", [...toDeliveryGoods("returned", { sessionDrawer: 2 }), PENDING_DELIVERY]),
  toApproveCase("a delivery on a trip that is not received", [...toDeliveryGoods("open"), PENDING_DELIVERY]),
  toApproveCase("a cash payment in a closed drawer", [toPayment(), ...PENDING_PAYMENT]),
  toApproveCase("a cash payment in an open drawer", [toPayment({ drawerSessionId: toDrawerSessionId(1) }), ...PENDING_PAYMENT]),
  toApproveCase("an e-wallet payment in a closed drawer", [toPayment({ method: "e_wallet" }), ...PENDING_PAYMENT]),
  toApproveCase("a payment to the owner has no drawer", [toPayment({ source: "owner", drawerSessionId: undefined }), ...PENDING_PAYMENT]),
  toApproveCase("a payment on a trip that is not received", [...toTrip("open"), toTripPayment(), ...PENDING_PAYMENT]),
  toApproveCase("a cash payment on a received trip", [...toTrip("returned", 3), toTripPayment(), ...PENDING_PAYMENT]),
  toApproveCase("an e-wallet payment on a received trip", [...toTrip("reconciled", 3), toTripPayment({ method: "e_wallet" }), ...PENDING_PAYMENT]),
  toApproveCase("a voided payment", [toPayment({ isVoided: true }), ...PENDING_PAYMENT]),
  toApproveCase("a voided sale", [...toSaleGoods({ isVoided: true }), toPending()]),
  toApproveCase("a voided delivery", [...toDeliveryGoods("open", { isVoided: true }), PENDING_DELIVERY]),
  toApproveCase("the sale is gone", [toPending()]),
  toApproveCase("stock of a consumable that has no row", [toSale(), toUsage(1, 9, -1.5), toPending()]),
  toApproveCase("an approved void", [...toSaleGoods(), toPending({ status: "approved", approvedBy: OWNER_ID })]),
  toApproveCase("a rejected void", [...toSaleGoods(), toPending({ status: "rejected", approvedBy: OWNER_ID })]),
  toApproveCase("a decided void of a sale that is gone", [toPending({ status: "rejected", approvedBy: OWNER_ID })]),
  toApproveCase("an unknown void", PENDING_SALE, { id: UNKNOWN_VOID_ID }),
  toApproveCase("a null id", PENDING_SALE, { id: null }),
  toApproveCase("an id in capitals", PENDING_SALE, { id: VOID_ID.toUpperCase() }),
  ...toPermissionAccessCases({
    permissions: ["sales.manage"],
    call: (name, { actor, setup = [] }) => toApproveCase(name, [...PENDING_SALE, ...setup], { actor }),
  }),
  ...["sales.manage", "sales.counter"].map((code) =>
    toApproveCase(`a holder of only ${code}`, [...toHolderStatements([code]), ...PENDING_SALE], {
      actor: code === "sales.manage" ? AS_HOLDER_OWNER : AS_HOLDER_CASHIER,
    })
  ),
];

const REFUNDS_ON_FILE = [
  toVoidRefundStatement({ n: 1, voidNumber: 1, amount: 311, createdAt: "2026-06-15T02:00:00.000Z" }),
  toVoidRefundStatement({ n: 3, voidNumber: 1, amount: 211, createdAt: "2026-06-15T01:30:00.000Z" }),
  toVoidRefundStatement({ n: 2, voidNumber: 1, amount: 111, createdAt: "2026-06-15T01:30:00.000Z" }),
  toVoidRefundStatement({ n: 4, voidNumber: 2, amount: 411, createdAt: "2026-06-15T01:00:00.000Z" }),
];

type TRejectOptions = TCaseOptions & { id?: TJson; body?: TJson };

const toRejectCase = (name: string, setup: readonly string[], { id = VOID_ID, body = { reason: "Keep the sale" }, ...options }: TRejectOptions = {}) =>
  toCase(name, { id, body }, { ...options, setup });

const toRejectReasonCase = (name: string, reason: TJson) => toRejectCase(name, PENDING_SALE, { body: { reason } });

const REJECT_CASES = [
  toRejectCase("one of two pending voids", [...PENDING_SALE, toVoidStatement({ n: 2, refId: SALE_ID })]),
  toRejectCase("a void of a voided sale", [...toSaleGoods({ isVoided: true }), toPending()]),
  toRejectCase("a void of a sale that is gone", [toPending()]),
  toRejectCase("a void of a delivery", [...toDeliveryGoods("open"), PENDING_DELIVERY]),
  toRejectCase("a void of a payment", [toPayment(), ...PENDING_PAYMENT]),
  toRejectCase("the first refund of two at one time", [...PENDING_SALE, toVoidStatement({ n: 2, refId: toSaleId(2) }), ...REFUNDS_ON_FILE]),
  toRejectCase("an approved void", [...toSaleGoods(), toPending({ status: "approved", approvedBy: OWNER_ID })]),
  toRejectCase("a rejected void", [...toSaleGoods(), toPending({ status: "rejected", approvedBy: OWNER_ID })]),
  toRejectCase("an unknown void", PENDING_SALE, { id: UNKNOWN_VOID_ID }),
  toRejectCase("a null id", PENDING_SALE, { id: null }),
  toRejectCase("an unknown void and a bad body", PENDING_SALE, { id: UNKNOWN_VOID_ID, body: {} }),
  toRejectCase("a decided void and a bad body", [...toSaleGoods(), toPending({ status: "rejected", approvedBy: OWNER_ID })], { body: {} }),
  ...BAD_BODIES.map(([name, body]) => toRejectCase(name, PENDING_SALE, { body })),
  toRejectReasonCase("a null reason", null),
  toRejectReasonCase("a number as the reason", 5),
  toRejectReasonCase("an empty reason", ""),
  toRejectReasonCase("a reason of spaces", "   "),
  toRejectReasonCase("a reason with spaces around it", "\t\u00a0 Keep it \n"),
  toRejectReasonCase("a reason of 255 characters", "b".repeat(255)),
  toRejectReasonCase("a reason of 256 characters", "b".repeat(256)),
  toRejectReasonCase("a reason of 255 characters outside the basic plane", ASTRAL.repeat(255)),
  toRejectReasonCase("a reason of 256 characters outside the basic plane", ASTRAL.repeat(256)),
  toRejectCase("without a permission and a bad body", toHolderStatements(["sales.counter"]), { actor: AS_HOLDER_CASHIER, body: {} }),
  ...toPermissionAccessCases({
    permissions: ["sales.manage"],
    call: (name, { actor, setup = [] }) => toRejectCase(name, [...PENDING_SALE, ...setup], { actor }),
  }),
  ...["sales.manage", "sales.counter"].map((code) =>
    toRejectCase(`a holder of only ${code}`, [...toHolderStatements([code]), ...PENDING_SALE], {
      actor: code === "sales.manage" ? AS_HOLDER_OWNER : AS_HOLDER_CASHIER,
    })
  ),
];

const toCreateCall = (body: TJson = SALE_BODY, actor: TActor = AS_CASHIER) => toMoneyCall({ fn: "create_void", body, actor });
const toApproveCall = (n = 1): TRaceCall => ({ fn: "approve_void", args: { id: toVoidId(n) }, now: COUNTER_NOW, ...AS_OWNER });

const REJECT: TRaceCall = { fn: "reject_void", args: { id: VOID_ID, body: { reason: "Keep it" } }, now: COUNTER_NOW, ...AS_OWNER };
const CLOSE = toMoneyCall({ fn: "close_drawer", body: { countedCash: 50 }, actor: AS_CASHIER });

const toReceiveCall = (cashRemitted: number): TRaceCall => ({
  fn: "receive_trip",
  args: { id: toTripId(1), body: { lines: [{ productId: toStockProductId(1), returnedFull: 2, returnedEmpty: 1 }], cashRemitted } },
  now: COUNTER_NOW,
  ...AS_CASHIER,
});

const toRaceSetup = (statements: readonly string[]) => [...VOID_SHELF, ...statements];

const SALE_PRICE = `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(1)}', 3000, '${SETUP_TIME}')`;
const REGULAR = 2;

const toRegularGoods = (amount: number) => [
  toSale({ customer: REGULAR, type: "credit", amount }),
  toSaleLineStatement({ sale: 1, productId: toStockProductId(1), qty: 4 }),
  toLent(1, 4, REGULAR),
];

const NEXT_SALE = toMoneyCall({
  fn: "create_walk_in_sale",
  body: { customerId: toCustomerId(REGULAR), lines: [{ productId: toStockProductId(1), qty: 4, borrowed: 4, returned: 0 }], paymentType: "credit" },
  actor: AS_CASHIER,
});

const RETURN_FIFTEEN = toMoneyCall({
  fn: "commit_container_return",
  body: { customerId: toCustomerId(1), lines: [{ containerType: "round", qty: 15 }] },
  actor: AS_OTHER_CASHIER,
});

const HELD_BEFORE = toContainerMovementStatement({ n: 1, customer: 1, qty: 1 });
const RETURN_SETUP = [...toSaleGoods(), HELD_BEFORE];

const OTHER_OWED = toDeliveryStatement({ n: 2, customer: REGULAR, at: SETUP_TIME, amount: 7000 });

const toPayAll = (amount: number) =>
  toMoneyCall({ fn: "create_payment", body: toPaymentBody({ customerId: toCustomerId(REGULAR), amount }), actor: AS_OTHER_CASHIER });

const OWED_WITH_CONTAINERS = [...toRegularGoods(20_000), OTHER_OWED];
const OWED_WITHOUT_CONTAINERS = [toSale({ customer: REGULAR, type: "credit", amount: 20_000 }), OTHER_OWED];

const TWO_SALES = [toSale(), OTHER_SALE];
const RETURNING_DELIVERY = toDeliveryGoods("returning");

const CREATE_RACES = [
  { name: "two cashiers void one sale", setup: toRaceSetup(toSaleGoods()), first: toCreateCall(), second: toCreateCall(SALE_BODY, AS_OTHER_CASHIER) },
  {
    name: "two cashiers ask to void one sale",
    setup: toRaceSetup(toSaleGoods({ amount: 60_000 })),
    first: toCreateCall(),
    second: toCreateCall(SALE_BODY, AS_OTHER_CASHIER),
  },
  {
    name: "two voids pay from one drawer",
    setup: toRaceSetup(TWO_SALES),
    first: toCreateCall(),
    second: toCreateCall(toBody("walk_in_sale", toSaleId(2)), AS_OTHER_CASHIER),
  },
  { name: "a void before the drawer of the sale closes", setup: toRaceSetup(toSaleGoods({ drawer: 1 })), first: toCreateCall(), second: CLOSE },
  { name: "the drawer of the sale closes before a void", setup: toRaceSetup(toSaleGoods({ drawer: 1 })), first: CLOSE, second: toCreateCall() },
  { name: "a void before the drawer that pays closes", setup: toRaceSetup(toSaleGoods()), first: toCreateCall(), second: CLOSE },
  { name: "the drawer that pays closes before a void", setup: toRaceSetup(toSaleGoods()), first: CLOSE, second: toCreateCall() },
  {
    name: "a void before a sale that needs its containers and its credit",
    setup: toRaceSetup([...toRegularGoods(20_000), SALE_PRICE, toStationStockStatement({ n: 1, qty: 4 })]),
    first: toCreateCall(),
    second: NEXT_SALE,
  },
  {
    name: "a sale before a void of the same customer",
    setup: toRaceSetup([...toRegularGoods(10_000), SALE_PRICE, toStationStockStatement({ n: 1, qty: 9 })]),
    first: NEXT_SALE,
    second: toCreateCall(),
  },
  { name: "a void before a return of the containers it takes back", setup: toRaceSetup(RETURN_SETUP), first: toCreateCall(), second: RETURN_FIFTEEN },
  { name: "a return before a void of the containers", setup: toRaceSetup(RETURN_SETUP), first: RETURN_FIFTEEN, second: toCreateCall() },
  { name: "a void before a payment of the whole balance", setup: toRaceSetup(OWED_WITH_CONTAINERS), first: toCreateCall(), second: toPayAll(27_000) },
  { name: "a payment of the whole balance before a void", setup: toRaceSetup(OWED_WITH_CONTAINERS), first: toPayAll(27_000), second: toCreateCall() },
  {
    name: "a void of a credit sale without containers before a payment",
    setup: toRaceSetup(OWED_WITHOUT_CONTAINERS),
    first: toCreateCall(),
    second: toPayAll(27_000),
  },
  { name: "a void before its trip is received", setup: toRaceSetup(RETURNING_DELIVERY), first: toCreateCall(DELIVERY_BODY), second: toReceiveCall(700) },
  { name: "a trip is received before a void", setup: toRaceSetup(RETURNING_DELIVERY), first: toReceiveCall(700), second: toCreateCall(DELIVERY_BODY) },
  {
    name: "a void before an approval that pays from the same drawer",
    setup: toRaceSetup([...TWO_SALES, toPending()]),
    first: toCreateCall(toBody("walk_in_sale", toSaleId(2)), AS_OTHER_CASHIER),
    second: toApproveCall(),
  },
];

const APPROVE_RACES = [
  { name: "one void approved twice", setup: toRaceSetup(PENDING_SALE), first: toApproveCall(), second: toApproveCall() },
  { name: "an approval before a rejection", setup: toRaceSetup(PENDING_SALE), first: toApproveCall(), second: REJECT },
  { name: "an approval before a new void of the sale", setup: toRaceSetup(PENDING_SALE), first: toApproveCall(), second: toCreateCall() },
  { name: "a refused void before an approval", setup: toRaceSetup(PENDING_SALE), first: toCreateCall(), second: toApproveCall() },
  {
    name: "two pending voids of one sale approved at once",
    setup: toRaceSetup([...PENDING_SALE, toPending({ n: 2 })]),
    first: toApproveCall(),
    second: toApproveCall(2),
  },
  {
    name: "a trip is received with cash before an approval",
    setup: toRaceSetup([...RETURNING_DELIVERY, PENDING_DELIVERY]),
    first: toReceiveCall(700),
    second: toApproveCall(),
  },
  {
    name: "an approval before its trip is received with cash",
    setup: toRaceSetup([...RETURNING_DELIVERY, PENDING_DELIVERY]),
    first: toApproveCall(),
    second: toReceiveCall(700),
  },
  {
    name: "a trip is received without cash before an approval",
    setup: toRaceSetup([...RETURNING_DELIVERY, PENDING_DELIVERY]),
    first: toReceiveCall(0),
    second: toApproveCall(),
  },
  {
    name: "an approval before its trip is received without cash",
    setup: toRaceSetup([...RETURNING_DELIVERY, PENDING_DELIVERY]),
    first: toApproveCall(),
    second: toReceiveCall(0),
  },
  {
    name: "the drawer of the sale closes before an approval",
    setup: toRaceSetup([...toSaleGoods({ drawer: 1 }), toPending()]),
    first: CLOSE,
    second: toApproveCall(),
  },
  {
    name: "an approval before the drawer of the sale closes",
    setup: toRaceSetup([...toSaleGoods({ drawer: 1 }), toPending()]),
    first: toApproveCall(),
    second: CLOSE,
  },
  {
    name: "an approval before a payment of the whole balance",
    setup: toRaceSetup([...OWED_WITH_CONTAINERS, toPending()]),
    first: toApproveCall(),
    second: toPayAll(27_000),
  },
];

const REJECT_RACES = [
  { name: "one void rejected twice", setup: toRaceSetup(PENDING_SALE), first: REJECT, second: REJECT },
  { name: "a rejection before an approval", setup: toRaceSetup(PENDING_SALE), first: REJECT, second: toApproveCall() },
  { name: "an approval before a rejection of the same void", setup: toRaceSetup(PENDING_SALE), first: toApproveCall(), second: REJECT },
  { name: "a rejection before a new void of the sale", setup: toRaceSetup(PENDING_SALE), first: REJECT, second: toCreateCall() },
];

export const voidCases: TCasesByFunction = {
  create_void: { ...rpcContract.create_void, cases: CREATE_CASES, races: CREATE_RACES },
  approve_void: { ...rpcContract.approve_void, cases: APPROVE_CASES, races: APPROVE_RACES },
  reject_void: { ...rpcContract.reject_void, cases: REJECT_CASES, races: REJECT_RACES },
};
