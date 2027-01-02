import type { TDailyClosingSession } from "@wrs/contract/dailyReport";
import type { Transaction } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { selectDrawerSessions } from "../drawer/selectDrawerSessions.ts";
import { salesByMethod } from "./salesByMethod.ts";
import { stationFlow } from "./stationFlow.ts";
import { sumsByMethod } from "./sumsByMethod.ts";
import type { TReportDay } from "./toReportDay.ts";

export const readClosingSessions = async (trx: Transaction<TDatabase>, { startsAt, endsAt }: TReportDay): Promise<TDailyClosingSession[]> => {
  const rows = await selectDrawerSessions(trx)
    .innerJoinLateral(
      ({ ref, eb, and, or }) =>
        stationFlow()
          .where("m.created_by", "=", ref("s.cashier_id"))
          .where("m.created_at", ">=", ref("s.opened_at"))
          .where(({ ref: movement }) =>
            or([eb(movement("m.created_at"), "<=", ref("s.closed_at")), and([eb("s.closed_at", "is", null), eb(movement("m.created_at"), "<", endsAt)])])
          )
          .as("flow"),
      (join) => join.onTrue()
    )
    .select(({ selectFrom }) => [
      "b.cashWalkIns",
      "b.cashDeposits",
      "b.cashPayments",
      "b.riderRemittances",
      "b.drawerExpenses",
      "b.depositRefunds",
      "b.voidRefunds",
      "flow.out as containersOut",
      "flow.in as containersIn",
      jsonObjectFrom(
        selectFrom("walk_in_sales as w")
          .select(({ ref }) => salesByMethod({ amount: ref("w.amount"), method: ref("w.payment_type") }))
          .whereRef("w.drawer_session_id", "=", "s.id")
          .where("w.voided_at", "is", null)
      )
        .$notNull()
        .as("walkInSales"),
      jsonObjectFrom(
        selectFrom("payments as p")
          .select(({ ref }) => sumsByMethod({ amount: ref("p.amount"), method: ref("p.method") }))
          .whereRef("p.drawer_session_id", "=", "s.id")
          .where("p.voided_at", "is", null)
      )
        .$notNull()
        .as("collections"),
    ])
    .where("s.opened_at", ">=", startsAt)
    .where("s.opened_at", "<", endsAt)
    .orderBy("s.opened_at")
    .orderBy("s.id")
    .execute();

  return rows.map(({ firstName, lastName, openedAt, closedAt, createdAt, updatedAt, ...row }) => ({
    ...row,
    cashierName: toFullName({ firstName, lastName }),
    openedAt: openedAt.toISOString(),
    closedAt: closedAt?.toISOString() ?? null,
  }));
};
