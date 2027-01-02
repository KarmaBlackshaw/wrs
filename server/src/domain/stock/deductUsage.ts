import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { roundQty } from "./roundQty.ts";

type TDeductUsageOptions = { productId: string; qty: number; refType: string; refId: string };

export const deductUsage = async ({ trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">, { productId, qty, refType, refId }: TDeductUsageOptions) => {
  await trx
    .insertInto("stock_entries")
    .columns(["id", "created_at", "consumable_id", "kind", "qty", "ref_type", "ref_id", "created_by"])
    .expression((eb) =>
      eb
        .selectFrom("product_usages as u")
        .select(({ ref }) => [
          sql<string>`gen_random_uuid()`.as("id"),
          sql<Date>`${now}::timestamptz`.as("created_at"),
          "u.consumable_id",
          sql<"usage">`'usage'::public.stock_entry_kind`.as("kind"),
          roundQty(sql<number>`-${ref("u.qty_per_unit")} * ${qty}::integer`).as("qty"),
          sql<string>`${refType}::text`.as("ref_type"),
          sql<string>`${refId}::uuid`.as("ref_id"),
          sql<string>`${actor.id}::uuid`.as("created_by"),
        ])
        .where("u.product_id", "=", productId)
    )
    .execute();
};
