import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertProductOptions = {
  db: Kysely<TDatabase>;
  id: string;
  name: string;
  variationOf?: { parentId: string; label: string };
  containerType?: "round" | "slim";
};

export const insertProduct = async ({ db, id, name, variationOf, containerType }: TInsertProductOptions) => {
  await db
    .insertInto("products")
    .values({
      id,
      name,
      kind: "refill",
      container_type: containerType,
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
      parent_id: variationOf?.parentId,
      variation_label: variationOf?.label,
    })
    .execute();
};
