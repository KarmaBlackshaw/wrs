import type { TCustomerPriceSet } from "@wrs/contract/pricing";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { customerIdNotFound } from "../../lib/errors/customerIdNotFound.ts";
import { productNotFound } from "../../lib/errors/productNotFound.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { toEffectiveFrom } from "./toEffectiveFrom.ts";

export const setCustomerPrice = async ({ trx, now }: TCtx, { customer_id: customerId, body }: { customer_id: string | null; body: TCustomerPriceSet }) => {
  const customer = await lockCustomer(trx, customerId, () => customerIdNotFound(customerId));
  const product = await trx.selectFrom("products").select("id").where("id", "=", body.productId).executeTakeFirst();

  if (!product) {
    throw productNotFound(body.productId);
  }

  const price = await trx
    .insertInto("customer_prices")
    .values({ customer_id: customer.id, product_id: product.id, amount: body.amount, effective_from: toEffectiveFrom(body.effectiveFrom, now) })
    .onConflict((conflict) => conflict.columns(["customer_id", "product_id", "effective_from"]).doUpdateSet((eb) => ({ amount: eb.ref("excluded.amount") })))
    .returning((eb) => [
      "customer_id as customerId",
      "product_id as productId",
      eb.ref("amount").$notNull().as("amount"),
      isoText(eb.ref("effective_from")).as("effectiveFrom"),
    ])
    .executeTakeFirstOrThrow();

  const { productName } = await trx.selectFrom("products").select("name as productName").where("id", "=", product.id).executeTakeFirstOrThrow();

  return { ...price, productName };
};
