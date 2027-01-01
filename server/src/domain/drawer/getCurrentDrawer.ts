import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectExpenses } from "../expense/selectExpenses.ts";
import { toExpense } from "../expense/toExpense.ts";
import { selectDrawerSessions } from "./selectDrawerSessions.ts";
import { toDrawerSession } from "./toDrawerSession.ts";

export const getCurrentDrawer = async ({ trx, actor }: TCtx) => {
  const row = await selectDrawerSessions(trx)
    .select([
      "b.opening",
      "b.cashWalkIns",
      "b.cashDeposits",
      "b.cashPayments",
      "b.riderRemittances",
      "b.drawerExpenses",
      "b.depositRefunds",
      "b.voidRefunds",
      "b.expected",
    ])
    .where("s.cashier_id", "=", actor.id)
    .where("s.closed_at", "is", null)
    .limit(1)
    .executeTakeFirst();

  if (!row) {
    return null;
  }

  const { opening, cashWalkIns, cashDeposits, cashPayments, riderRemittances, drawerExpenses, depositRefunds, voidRefunds, expected, ...session } = row;

  const expenses = await selectExpenses(trx)
    .where("x.drawer_session_id", "=", session.id)
    .where("x.source", "=", "drawer")
    .where("x.deleted_at", "is", null)
    .orderBy("x.created_at", "desc")
    .orderBy("x.id", "desc")
    .execute();

  return {
    session: toDrawerSession(session),
    breakdown: { opening, cashWalkIns, cashDeposits, cashPayments, riderRemittances, drawerExpenses, depositRefunds, voidRefunds, expected },
    expenses: expenses.map(toExpense),
  };
};
