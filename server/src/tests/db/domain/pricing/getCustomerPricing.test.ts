import { expect, onTestFinished, test } from "vitest";
import { getCustomerPricing } from "../../../../domain/pricing/getCustomerPricing.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000231";
const FIRST_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000232";
const SECOND_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000233";

test("two products with one name and one time come back by product id", async () => {
  const { db } = await openSeededDb();
  onTestFinished(() => db.destroy());
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertCustomer({ db, id: CUSTOMER_ID });

  for (const id of [SECOND_PRODUCT_ID, FIRST_PRODUCT_ID]) {
    await insertProduct({ db, id, name: "Same" });
    await db.insertInto("customer_prices").values({ customer_id: CUSTOMER_ID, product_id: id, amount: 1, effective_from: "2026-01-01T00:00:00Z" }).execute();
  }

  const { prices } = await runHandler({ db, actorId: ownerId, run: (ctx) => getCustomerPricing(ctx, { customer_id: CUSTOMER_ID }) });

  expect(prices.map(({ productId }) => productId)).toEqual([FIRST_PRODUCT_ID, SECOND_PRODUCT_ID]);
});
