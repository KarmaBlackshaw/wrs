import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { customerIdNotFound } from "../../lib/errors/customerIdNotFound.ts";

export const getCustomerPricing = async ({ trx, now }: TCtx, { customer_id: customerId }: { customer_id: string | null }) => {
  const customer = await trx.selectFrom("customers").select(["id", "customer_type as customerType"]).where("id", "=", customerId).executeTakeFirst();

  if (!customer) {
    throw customerIdNotFound(customerId);
  }

  const prices = await trx
    .selectFrom("customer_prices as listed")
    .innerJoin("products as product", "product.id", "listed.product_id")
    .select((eb) => [
      "listed.customer_id as customerId",
      "listed.product_id as productId",
      "product.name as productName",
      eb.ref("listed.amount").$notNull().as("amount"),
      isoText(eb.ref("listed.effective_from")).as("effectiveFrom"),
    ])
    .where("listed.customer_id", "=", customer.id)
    .where("listed.amount", "is not", null)
    .where((eb) =>
      eb.or([
        eb("listed.effective_from", ">", now),
        eb(
          "listed.effective_from",
          "=",
          eb
            .selectFrom("customer_prices as current")
            .select((inner) => inner.fn.max("current.effective_from").as("effectiveFrom"))
            .whereRef("current.customer_id", "=", "listed.customer_id")
            .whereRef("current.product_id", "=", "listed.product_id")
            .where("current.effective_from", "<=", now)
        ),
      ])
    )
    .orderBy("product.name")
    .orderBy("listed.effective_from")
    .orderBy("listed.product_id")
    .execute();

  return { customerType: customer.customerType, prices };
};
