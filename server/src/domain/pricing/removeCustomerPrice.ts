import type { TCustomerPriceRemove } from "@wrs/contract/pricing";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerIdNotFound } from "../../lib/errors/customerIdNotFound.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { toEffectiveFrom } from "./toEffectiveFrom.ts";

type TRemoveCustomerPriceArgs = { customer_id: string | null; body: TCustomerPriceRemove };

export const removeCustomerPrice = async ({ trx, now }: TCtx, { customer_id: customerId, body }: TRemoveCustomerPriceArgs) => {
  const customer = await lockCustomer(trx, customerId, () => customerIdNotFound(customerId));

  const version = await trx
    .selectFrom("customer_prices")
    .select("product_id")
    .where("customer_id", "=", customer.id)
    .where("product_id", "=", body.productId)
    .limit(1)
    .executeTakeFirst();

  if (!version) {
    throw new DomainError({
      statusCode: 404,
      code: "not_found",
      message: "Customer price not found.",
      details: { productId: body.productId.toLowerCase() },
    });
  }

  const removed = await trx
    .insertInto("customer_prices")
    .values({ customer_id: customer.id, product_id: body.productId, amount: null, effective_from: toEffectiveFrom(body.effectiveFrom, now) })
    .onConflict((conflict) => conflict.columns(["customer_id", "product_id", "effective_from"]).doUpdateSet({ amount: null }))
    .returning(["customer_id as customerId", "product_id as productId"])
    .executeTakeFirstOrThrow();

  return removed;
};
