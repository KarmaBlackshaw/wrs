import { expect, onTestFinished, test } from "vitest";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000251";
const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000252";

test("answers the name the product got while the price waited for it", async () => {
  const { app, db, close } = await openSeededApp();
  onTestFinished(close);
  await insertProduct({ db, id: PRODUCT_ID, name: "Ice" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  const cookies = await logInCookies({ app, username: "owner" });
  const held = await holdTransaction(db);
  await held.selectFrom("products").select("id").where("id", "=", PRODUCT_ID).forUpdate().execute();
  await held.updateTable("products").set({ name: "Crushed ice" }).where("id", "=", PRODUCT_ID).execute();

  const call = startTracked(() =>
    postRpc({ app, cookies, fn: "set_customer_price", payload: { customer_id: CUSTOMER_ID, body: { productId: PRODUCT_ID, amount: 2000 } } })
  );
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(response.json()).toMatchObject({ productName: "Crushed ice" });
});

test("waits for the customer before it locks the product", async () => {
  const { app, db, close } = await openSeededApp();
  onTestFinished(close);
  await insertProduct({ db, id: PRODUCT_ID, name: "Ice" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  const cookies = await logInCookies({ app, username: "owner" });
  const held = await holdCustomer({ db, id: CUSTOMER_ID });

  const call = startTracked(() =>
    postRpc({ app, cookies, fn: "set_customer_price", payload: { customer_id: CUSTOMER_ID, body: { productId: PRODUCT_ID, amount: 2000 } } })
  );
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  const freeProducts = await db.selectFrom("products").select("id").where("id", "=", PRODUCT_ID).forUpdate().skipLocked().execute();
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(freeProducts).toEqual([{ id: PRODUCT_ID }]);
  expect(response.statusCode).toBe(200);
});
