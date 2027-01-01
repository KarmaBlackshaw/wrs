import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertProduct } from "./insertProduct.ts";

type TInsertPricedProductOptions = { db: Kysely<TDatabase>; name: string; amount: number; containerType?: "round" | "slim" };

export const insertPricedProduct = async ({ db, name, amount, containerType }: TInsertPricedProductOptions) => {
  const id = randomUUID();
  await insertProduct({ db, id, name, containerType });
  await db.insertInto("prices").values({ product_id: id, amount, effective_from: "2026-01-01T00:00:00Z" }).execute();

  return id;
};
