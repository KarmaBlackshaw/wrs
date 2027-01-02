import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import type { TWrittenCase } from "../../types.ts";
import { SETUP_TIME } from "../support/setupTime.ts";
import { toCustomerStatement } from "../support/toCustomerStatement.ts";
import { toDeliveryId } from "../support/toDeliveryId.ts";
import { toDeliveryStatement } from "../support/toDeliveryStatement.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toTripStatement } from "../support/toTripStatement.ts";
import { toVoidStatement } from "../support/toVoidStatement.ts";
import { toWalkInId } from "../support/toWalkInId.ts";
import { toWalkInSaleStatement } from "../support/toWalkInSaleStatement.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

const ROWS = [
  toCustomerStatement({ n: 1, firstName: "Ana", lastName: "Cruz" }),
  toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME }),
  toTripStatement({ n: 1, loadedAt: SETUP_TIME }),
  toWalkInSaleStatement({ n: 1, at: first, amount: 101, type: "cash", session: 1 }),
  toDeliveryStatement({ n: 1, customer: 1, at: last, amount: 202, type: "e_wallet" }),
  toWalkInSaleStatement({ n: 2, at: noon, amount: 303, type: "credit", session: 1, customer: 1, isVoided: true }),
  toVoidStatement({ n: 1, refType: "walk_in_sale", refId: toWalkInId(2), status: "pending" }),
  toDeliveryStatement({ n: 2, customer: 1, at: noon, amount: 404, type: "credit" }),
  toVoidStatement({ n: 2, refType: "delivery", refId: toDeliveryId(2), status: "pending" }),
  toWalkInSaleStatement({ n: 3, at: "2026-06-10T03:00:00.000Z", amount: 2_147_483_647, type: "cash", session: 1 }),
  toVoidStatement({ n: 3, refType: "walk_in_sale", refId: toWalkInId(3), status: "rejected" }),
  toDeliveryStatement({ n: 3, customer: 1, at: "2026-06-10T02:00:00.000Z", amount: 606, type: "cash" }),
  toVoidStatement({ n: 4, refType: "delivery", refId: toDeliveryId(3), status: "approved" }),
  toVoidStatement({ n: 5, refType: "walk_in_sale", refId: toDeliveryId(3), status: "pending" }),
  toWalkInSaleStatement({ n: 4, at: before, amount: 707, type: "cash", session: 1 }),
  toDeliveryStatement({ n: 4, customer: 1, at: after, amount: 808 }),
];

export const salesCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: "sales", query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: "sales", query: { from: "2030-01-01", to: "2030-01-02" }, setup: ROWS }),
];
