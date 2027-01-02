import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertDeliveryLineOptions = { db: Kysely<TDatabase>; deliveryId: string; productId: string; qty: number };

export const insertDeliveryLine = async ({ db, deliveryId, productId, qty }: TInsertDeliveryLineOptions) => {
  await db.insertInto("delivery_lines").values({ delivery_id: deliveryId, product_id: productId, qty, unit_price: 2500 }).execute();
};
