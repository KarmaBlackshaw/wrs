import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJsonObject, TRace, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_PURCHASING } from "./support/clearPurchasing.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { STOCK_NOW } from "./support/stockNow.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toPurchaseLineStatement } from "./support/toPurchaseLineStatement.ts";
import { toPurchaseOrderId } from "./support/toPurchaseOrderId.ts";
import { toPurchaseOrderStatement } from "./support/toPurchaseOrderStatement.ts";
import { toPurchaseReceiptStatements } from "./support/toPurchaseReceiptStatements.ts";
import { toRaceCall } from "./support/toRaceCall.ts";
import { toSupplierStatement } from "./support/toSupplierStatement.ts";

type TOrderSetup = { status: TPurchaseOrderStatus; isSupplierActive?: boolean };

const ORDERED_AT = "2026-06-01T01:00:00.000Z";
const CLOSED_AT = "2026-06-02T01:00:00.000Z";
const ID = toPurchaseOrderId(1);
const UNKNOWN_ID = "00000000-0000-4000-ac00-0000000000ff";
const STATUSES = ["draft", "ordered", "partly_received", "received", "cancelled"] as const;

const toReceived = (status: TPurchaseOrderStatus) => {
  if (status !== "partly_received" && status !== "received") {
    return [];
  }

  return toPurchaseReceiptStatements(1, { lines: [{ n: 1, line: 1, qty: status === "received" ? 10 : 4 }] });
};

const toSetup = ({ status, isSupplierActive }: TOrderSetup) => [
  ...CLEAR_PURCHASING,
  ...CLEAR_STOCK,
  toConsumableStatement({ n: 1, name: "Cap" }),
  toSupplierStatement({ n: 1, isActive: isSupplierActive }),
  toPurchaseOrderStatement({
    n: 1,
    status,
    orderedAt: status === "draft" || status === "cancelled" ? undefined : ORDERED_AT,
    closedAt: status === "received" || status === "cancelled" ? CLOSED_AT : undefined,
  }),
  toPurchaseLineStatement({ n: 1, consumable: 1, qty: 10, unitCost: 250 }),
  ...toReceived(status),
];

const toCase = (name: string, id: string | null, setup: TOrderSetup): TWrittenCase => ({
  name,
  args: { id },
  setup: toSetup(setup),
  now: STOCK_NOW,
  ...AS_OWNER,
});

const toMatrix = (allowed: TPurchaseOrderStatus) => [
  ...STATUSES.map((status) => toCase(`an order that is ${status}`, ID, { status })),
  toCase("an unknown order", UNKNOWN_ID, { status: allowed }),
  toCase("an unknown order in capitals", UNKNOWN_ID.toUpperCase(), { status: allowed }),
  toCase("no order id", null, { status: allowed }),
  toCase("an order id in capitals", ID.toUpperCase(), { status: allowed }),
  toCase("an order whose supplier is inactive", ID, { status: allowed, isSupplierActive: false }),
];

const toCall = (fn: string, args: TJsonObject = { id: ID }) => toRaceCall(fn, args);

const toRace = (name: string, status: TPurchaseOrderStatus, [first, second]: readonly [string, string]): TRace => ({
  name,
  setup: toSetup({ status }),
  first: toCall(first),
  second: toCall(second),
});

const SEND = "send_purchase_order";
const CANCEL = "cancel_purchase_order";
const CLOSE = "close_purchase_order";

export const purchaseOrderStatusCases: TCasesByFunction = {
  send_purchase_order: {
    ...rpcContract.send_purchase_order,
    cases: [...toMatrix("draft"), toCase("a sent order whose supplier is inactive", ID, { status: "ordered", isSupplierActive: false })],
    races: [
      toRace("two sends", "draft", [SEND, SEND]),
      toRace("a send and then a cancel", "draft", [SEND, CANCEL]),
      toRace("a cancel and then a send", "draft", [CANCEL, SEND]),
    ],
  },
  cancel_purchase_order: {
    ...rpcContract.cancel_purchase_order,
    cases: toMatrix("ordered"),
    races: [toRace("a cancel and then a close", "ordered", [CANCEL, CLOSE]), toRace("a close and then a cancel", "partly_received", [CLOSE, CANCEL])],
  },
  close_purchase_order: {
    ...rpcContract.close_purchase_order,
    cases: toMatrix("partly_received"),
    races: [],
  },
};
