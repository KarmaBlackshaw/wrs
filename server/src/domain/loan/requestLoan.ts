import { randomUUID } from "node:crypto";
import type { TLoanRequest } from "@wrs/contract/loan";
import type { Insertable } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { loanOverMax } from "../../lib/errors/loanOverMax.ts";
import { readSettingAt } from "../setting/readSettingAt.ts";
import { readLoan } from "./readLoan.ts";
import { readLoanMaximum } from "./readLoanMaximum.ts";

type TTerms = Pick<Insertable<TDatabase["loans"]>, "rate_pct" | "method" | "term_months">;

export const requestLoan = async (ctx: TCtx, { body: { type, principal, termMonths } }: { body: TLoanRequest }) => {
  const { trx, actor, now } = ctx;
  const maximum = await readLoanMaximum(ctx);

  if (principal > maximum) {
    throw loanOverMax({ message: "The amount is over the maximum you can borrow.", field: "principal", max: maximum });
  }

  const save = async (terms: TTerms) => {
    const id = randomUUID();

    await trx
      .insertInto("loans")
      .values({ id, employee_id: actor.id, type, principal, status: "requested", created_at: now, ...terms })
      .execute();

    return readLoan(trx, id);
  };

  if (type === "advance") {
    return save({ rate_pct: 0, method: null, term_months: null });
  }

  if (termMonths === undefined) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "A loan needs a term.", details: { field: "termMonths" } });
  }

  const maxTermMonths = await readSettingAt(trx, { key: "loan.maxTermMonths", at: now });
  const ratePct = await readSettingAt(trx, { key: "loan.interestRatePct", at: now });
  const method = await readSettingAt(trx, { key: "loan.interestMethod", at: now });

  if (termMonths > maxTermMonths) {
    throw loanOverMax({ message: "The term is longer than the maximum allowed.", field: "termMonths", max: maxTermMonths });
  }

  return save({ rate_pct: ratePct, method, term_months: termMonths });
};
