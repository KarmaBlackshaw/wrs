import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import { OWNER_ID } from "../../constants/employees.ts";
import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, WASHER_ID } from "../support/employeeIds.ts";
import { SETUP_TIME } from "../support/setupTime.ts";
import { toCustomerId } from "../support/toCustomerId.ts";
import { toDrawerSessionId } from "../support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toExpenseStatement } from "../support/toExpenseStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toWalkInSaleStatement } from "../support/toWalkInSaleStatement.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

const DRAWER_PAYMENT = `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, drawer_session_id, method)
  values ('00000000-0000-4000-b561-000000000001', '${last}', '${SETUP_TIME}', '${toCustomerId(1)}', 11, '${OWNER_ID}', 'drawer',
    '${toDrawerSessionId(2)}', 'cash')`;

const ROWS = [
  toDrawerSessionStatement({
    n: 1,
    cashierId: CASHIER_ID,
    openedAt: first,
    closedAt: after,
    openingCash: 1000,
    expectedCash: 2000,
    countedCash: 2500,
    variance: 500,
  }),
  toDrawerSessionStatement({ n: 2, cashierId: WASHER_ID, openedAt: last, openingCash: 2_000_000_000 }),
  toWalkInSaleStatement({ n: 1, at: last, session: 2, amount: 2_000_000_000, type: "cash" }),
  toWalkInSaleStatement({ n: 2, at: last, session: 2, amount: 7, type: "e_wallet" }),
  DRAWER_PAYMENT,
  toExpenseStatement({ n: 1, source: "drawer", session: 2, amount: 3, date: to }),
  toDrawerSessionStatement({
    n: 3,
    cashierId: CASHIER_ID,
    openedAt: noon,
    closedAt: after,
    openingCash: 3000,
    expectedCash: 3100,
    countedCash: 3050,
    variance: -50,
  }),
  toDrawerSessionStatement({
    n: 4,
    cashierId: WASHER_ID,
    openedAt: noon,
    closedAt: after,
    openingCash: 4000,
    expectedCash: 4200,
    countedCash: 4100,
    variance: -100,
  }),
  toDrawerSessionStatement({ n: 5, openedAt: before, closedAt: after }),
  toDrawerSessionStatement({ n: 6, openedAt: after, closedAt: after }),
];

const SLUG = "cashier-variance";

export const cashierVarianceCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from, to }, setup: [] }),
];
