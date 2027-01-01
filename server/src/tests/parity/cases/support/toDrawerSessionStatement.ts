import { CASHIER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toDrawerSessionId } from "./toDrawerSessionId.ts";

type TDrawerSessionSetup = {
  n: number;
  cashierId?: string;
  openedAt?: string;
  openingCash?: number;
  closedAt?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
};

export const toDrawerSessionStatement = ({
  n,
  cashierId = CASHIER_ID,
  openedAt = SETUP_TIME,
  openingCash = 0,
  closedAt,
  countedCash,
  expectedCash,
  variance,
}: TDrawerSessionSetup) =>
  `insert into public.drawer_sessions (id, created_at, updated_at, cashier_id, opened_at, opening_cash, closed_at, counted_cash, expected_cash, variance)
    values ('${toDrawerSessionId(n)}', '${openedAt}', '${openedAt}', '${cashierId}', '${openedAt}', ${openingCash},
      ${closedAt === undefined ? "null" : `'${closedAt}'`}, ${countedCash ?? "null"}, ${expectedCash ?? "null"}, ${variance ?? "null"})`;
