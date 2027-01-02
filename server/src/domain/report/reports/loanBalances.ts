import { LOAN_STATUS_LABEL, LOAN_TYPE_LABEL } from "@wrs/contract/labels/loan";
import { sql } from "kysely";
import { toFullName } from "../../../lib/strings/toFullName.ts";
import { defineReport } from "../defineReport.ts";

export const loanBalances = defineReport({
  columns: {
    employee: { label: "Employee", format: "text" },
    type: { label: "Type", format: "text" },
    principal: { label: "Principal", format: "money" },
    status: { label: "Status", format: "text" },
    balance: { label: "Balance", format: "money" },
  },
  readRows: async ({ trx }, { endsAt }) => {
    const loans = trx
      .selectFrom("loans as l")
      .innerJoin("employees as e", "e.id", "l.employee_id")
      .innerJoinLateral(
        (eb) =>
          eb
            .selectFrom("installments as i")
            .leftJoin("pay_runs as r", "r.id", "i.pay_run_id")
            .select((inner) => inner.fn.coalesce(inner.fn.sum<number>("i.principal_part"), inner.lit(0)).as("principal"))
            .whereRef("i.loan_id", "=", "l.id")
            .where("i.paid", "=", true)
            .where((inner) => inner.or([inner("r.finalized_at", "is", null), inner("r.finalized_at", "<", endsAt)]))
            .as("settled"),
        (join) => join.onTrue()
      )
      .select((eb) => [
        "l.id",
        "e.first_name as firstName",
        "e.last_name as lastName",
        "l.type",
        "l.principal",
        "l.status",
        "l.released_at as releasedAt",
        sql<number>`${eb.ref("l.principal")} - ${eb.ref("settled.principal")}`.as("balance"),
      ])
      .where("l.released_at", "<", endsAt);

    const rows = await trx
      .selectFrom(loans.as("loan"))
      .selectAll()
      .where("loan.balance", ">", 0)
      .orderBy("loan.releasedAt", "desc")
      .orderBy("loan.id", "desc")
      .execute();

    return rows.map(({ firstName, lastName, type, principal, status, balance }) => ({
      employee: toFullName({ firstName, lastName }),
      type: LOAN_TYPE_LABEL[type],
      principal,
      status: LOAN_STATUS_LABEL[status],
      balance,
    }));
  },
});
