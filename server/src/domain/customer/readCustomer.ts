import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerNotFound } from "../../lib/errors/customerNotFound.ts";
import { selectCustomers } from "./selectCustomers.ts";
import { toCustomer } from "./toCustomer.ts";

export const readCustomer = async (ctx: Pick<TCtx, "trx" | "now">, customerId: string | null) => {
  const row = await selectCustomers(ctx).where("v.id", "=", customerId).executeTakeFirst();

  if (!row) {
    throw customerNotFound();
  }

  return toCustomer(row);
};
