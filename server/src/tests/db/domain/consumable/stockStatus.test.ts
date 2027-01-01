import { expect, onTestFinished, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000321";
const ENTRY_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000322";

test.each([
  { onHand: 1.05, stockStatus: "soon" },
  { onHand: 1.051, stockStatus: "ok" },
])("$onHand on hand against a level of 0.7 is $stockStatus", async ({ onHand, stockStatus }) => {
  const { app, db, close } = await openSeededApp();
  onTestFinished(close);
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Cap", reorderLevel: 0.7 });

  await db
    .insertInto("stock_entries")
    .values({ id: ENTRY_ID, consumable_id: CONSUMABLE_ID, kind: "restock", qty: onHand, created_by: ownerId, created_at: "2026-01-01T00:00:00Z" })
    .execute();

  const cookies = await logInCookies({ app, username: "owner" });

  const response = await postRpc({ app, cookies, fn: "list_consumables" });

  expect(response.json()).toContainEqual(expect.objectContaining({ id: CONSUMABLE_ID, onHand, stockStatus }));
});
