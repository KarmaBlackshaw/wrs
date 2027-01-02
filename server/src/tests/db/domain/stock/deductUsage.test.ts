import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { deductUsage } from "../../../../domain/stock/deductUsage.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const deduct = async (productId: string, qty: number) => {
  const { db } = seeded;
  const refId = randomUUID();
  await runHandler({ db, actorId: ownerId, now: NOW, run: (ctx) => deductUsage(ctx, { productId, qty, refType: "walk_in_sale", refId }) });

  const entries = await db
    .selectFrom("stock_entries")
    .select(["consumable_id", "kind", "qty", "ref_type", "created_by", "created_at"])
    .where("ref_id", "=", refId)
    .orderBy("qty")
    .execute();

  return entries;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("one entry per supply of the product, times the quantity; none for a product without supplies", async () => {
  const { db } = seeded;
  const productId = randomUUID();
  const plainId = randomUUID();
  const capId = randomUUID();
  const labelId = randomUUID();
  await insertProduct({ db, id: productId, name: "Usage product" });
  await insertProduct({ db, id: plainId, name: "Usage none" });
  await insertConsumable({ db, id: capId, name: "Usage cap" });
  await insertConsumable({ db, id: labelId, name: "Usage label" });

  await db
    .insertInto("product_usages")
    .values([
      { product_id: productId, consumable_id: capId, qty_per_unit: 2 },
      { product_id: productId, consumable_id: labelId, qty_per_unit: 0.333 },
    ])
    .execute();

  const entries = await deduct(productId, 7);
  const none = await deduct(plainId, 7);

  const common = { kind: "usage", ref_type: "walk_in_sale", created_by: ownerId, created_at: NOW };

  expect(entries).toEqual([
    { ...common, consumable_id: capId, qty: -14 },
    { ...common, consumable_id: labelId, qty: -2.331 },
  ]);

  expect(none).toEqual([]);
});
