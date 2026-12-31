import { sql } from "kysely";
import { z } from "zod";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import type { TFunctionCases, TParityHandler } from "../../types.ts";
import { requirePermission } from "./requirePermission.ts";
import { toyCases } from "./toyCases.ts";

const [chargeCase] = toyCases.toy_charge.cases;

const access = { actorId: chargeCase?.actorId, workspace: chargeCase?.workspace, now: chargeCase?.now };

const setup = chargeCase?.setup;

const toCredit = (amount: number) => ({ ...access, fn: "toy_credit", args: { amount } });

const toyCreditArgs = z.object({ amount: z.int().nullable() });

export const toyCreditCases: TFunctionCases = {
  args: toyCreditArgs,
  result: z.null(),
  cases: [1, 2, 3, 4, 5].map((amount) => ({ ...access, name: `credit ${amount}`, args: { amount }, setup })),
  races: [{ name: "two credits", setup, first: toCredit(20), second: toCredit(30) }],
};

export const toCreditHandler = ({ isReadFirst }: { isReadFirst: boolean }): TParityHandler => ({
  kind: "write",
  run: async (call) => {
    const { args, trx } = call;
    await requirePermission(call, "receivables.manage");
    const { success, data } = toyCreditArgs.safeParse(args);

    if (!success) {
      throw new DomainError({ statusCode: 400, code: "validation", message: "The request is invalid." });
    }

    const { rows } = await sql<{ balance: number }>`select credit_limit as balance from public.customers where phone = 'toy phone'`.execute(trx);
    const balance = isReadFirst ? sql`${rows[0]?.balance}::integer` : sql`credit_limit`;

    await sql`update public.customers set credit_limit = ${balance} + ${data.amount}::integer where phone = 'toy phone'`.execute(trx);
  },
});
