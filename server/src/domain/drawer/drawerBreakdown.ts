import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const drawerBreakdown = (sessionId: Expression<string>) => {
  const eb = expressionBuilder<TDatabase, never>();

  const parts = eb
    .selectFrom("drawer_sessions as breakdown_session")
    .select((row) => [
      sql<number>`${row.ref("breakdown_session.opening_cash")}::bigint`.as("opening"),
      row
        .selectFrom("walk_in_sales as w")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("w.amount"), q.lit(0)).as("sum"))
        .whereRef("w.drawer_session_id", "=", "breakdown_session.id")
        .where("w.payment_type", "=", "cash")
        .where("w.voided_at", "is", null)
        .$asScalar()
        .$notNull()
        .as("cashWalkIns"),
      row
        .selectFrom("deposit_entries as c")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("c.amount"), q.lit(0)).as("sum"))
        .whereRef("c.drawer_session_id", "=", "breakdown_session.id")
        .where("c.kind", "=", "collected")
        .where("c.method", "=", "cash")
        .$asScalar()
        .$notNull()
        .as("cashDeposits"),
      row
        .selectFrom("payments as p")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("p.amount"), q.lit(0)).as("sum"))
        .whereRef("p.drawer_session_id", "=", "breakdown_session.id")
        .where("p.method", "=", "cash")
        .where("p.voided_at", "is", null)
        .$asScalar()
        .$notNull()
        .as("cashPayments"),
      row
        .selectFrom("trips as t")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("t.cash_remitted"), q.lit(0)).as("sum"))
        .whereRef("t.received_drawer_session_id", "=", "breakdown_session.id")
        .$asScalar()
        .$notNull()
        .as("riderRemittances"),
      row
        .selectFrom("expenses as x")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("x.amount"), q.lit(0)).as("sum"))
        .whereRef("x.drawer_session_id", "=", "breakdown_session.id")
        .where("x.source", "=", "drawer")
        .where("x.deleted_at", "is", null)
        .$asScalar()
        .$notNull()
        .as("drawerExpenses"),
      row
        .selectFrom("deposit_entries as r")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("r.amount"), q.lit(0)).as("sum"))
        .whereRef("r.drawer_session_id", "=", "breakdown_session.id")
        .where("r.kind", "=", "refunded")
        .where("r.method", "=", "cash")
        .$asScalar()
        .$notNull()
        .as("depositRefunds"),
      row
        .selectFrom("void_refunds as v")
        .select((q) => q.fn.coalesce(q.fn.sum<number>("v.amount"), q.lit(0)).as("sum"))
        .whereRef("v.drawer_session_id", "=", "breakdown_session.id")
        .where("v.method", "=", "cash")
        .$asScalar()
        .$notNull()
        .as("voidRefunds"),
    ])
    .where("breakdown_session.id", "=", sessionId);

  return eb
    .selectFrom(parts.as("part"))
    .selectAll("part")
    .select(({ ref }) =>
      sql<number>`${ref("part.opening")} + ${ref("part.cashWalkIns")} + ${ref("part.cashDeposits")} + ${ref("part.cashPayments")}
        + ${ref("part.riderRemittances")} - ${ref("part.drawerExpenses")} - ${ref("part.depositRefunds")} - ${ref("part.voidRefunds")}`.as("expected")
    );
};
