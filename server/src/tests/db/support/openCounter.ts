import { randomUUID } from "node:crypto";
import { insertConsumable } from "./insertConsumable.ts";
import { insertPricedProduct } from "./insertPricedProduct.ts";
import { logInCookies } from "./logInCookies.ts";
import { openSeededApp } from "./openSeededApp.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

export const openCounter = async () => {
  const { app, db, close } = await openSeededApp();

  const logIn = async (username: string) => {
    const id = await readEmployeeId({ db, username });
    const cookies = await logInCookies({ app, username });

    return { id, cookies };
  };

  const owner = await logIn("owner");
  const cashier = await logIn("cashier");

  const roundId = await insertPricedProduct({ db, name: "Counter round", amount: 3500, containerType: "round" });
  const slimId = await insertPricedProduct({ db, name: "Counter slim", amount: 2500, containerType: "slim" });
  const boxId = await insertPricedProduct({ db, name: "Counter box", amount: 1000 });

  const capId = randomUUID();
  const labelId = randomUUID();
  await insertConsumable({ db, id: capId, name: "Counter cap" });
  await insertConsumable({ db, id: labelId, name: "Counter label" });

  await db
    .insertInto("product_usages")
    .values([
      { product_id: roundId, consumable_id: capId, qty_per_unit: 1 },
      { product_id: roundId, consumable_id: labelId, qty_per_unit: 0.125 },
    ])
    .execute();

  return { app, db, close, owner, cashier, roundId, slimId, boxId, capId, labelId };
};
