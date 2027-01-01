import type { TStockEntryListQuery } from "@wrs/contract/consumable";
import { expect, onTestFinished, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000331";
const LOWER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000332";
const HIGHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000333";

test("entries created at one instant come back by id descending, also across pages", async () => {
  const { app, db, close } = await openSeededApp();
  onTestFinished(close);
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Cap" });

  for (const id of [LOWER_ID, HIGHER_ID]) {
    await db
      .insertInto("stock_entries")
      .values({ id, consumable_id: CONSUMABLE_ID, kind: "restock", qty: 1, created_by: ownerId, created_at: "2026-01-01T00:00:00Z" })
      .execute();
  }

  const cookies = await logInCookies({ app, username: "owner" });

  const list = (query: TStockEntryListQuery) => postRpc({ app, cookies, fn: "list_stock_entries", payload: { query } });

  const both = await list({ consumableId: CONSUMABLE_ID });
  const first = await list({ consumableId: CONSUMABLE_ID, page: 1, pageSize: 1 });
  const second = await list({ consumableId: CONSUMABLE_ID, page: 2, pageSize: 1 });

  expect(both.json()).toMatchObject({ total: 2, items: [{ id: HIGHER_ID }, { id: LOWER_ID }] });
  expect(first.json()).toMatchObject({ total: 2, items: [{ id: HIGHER_ID }] });
  expect(second.json()).toMatchObject({ total: 2, items: [{ id: LOWER_ID }] });
});
