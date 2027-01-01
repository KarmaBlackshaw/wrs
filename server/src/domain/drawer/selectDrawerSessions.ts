import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { drawerBreakdown } from "./drawerBreakdown.ts";

export const selectDrawerSessions = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("drawer_sessions as s")
    .innerJoin("employees as e", "e.id", "s.cashier_id")
    .innerJoinLateral(
      (eb) => drawerBreakdown(eb.ref("s.id")).as("b"),
      (join) => join.onTrue()
    )
    .select((eb) => [
      "s.id",
      "s.cashier_id as cashierId",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "s.opened_at as openedAt",
      "s.opening_cash as openingCash",
      "s.closed_at as closedAt",
      "s.counted_cash as countedCash",
      eb
        .case()
        .when(eb.or([eb("s.closed_at", "is", null), eb("s.expected_cash", "is", null)]))
        .then(eb.ref("b.expected"))
        .else(eb.ref("s.expected_cash"))
        .end()
        .$notNull()
        .as("expectedCash"),
      "s.variance",
      "s.created_at as createdAt",
      "s.updated_at as updatedAt",
    ]);
