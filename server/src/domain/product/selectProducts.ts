import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { priceAt } from "./priceAt.ts";

export const selectProducts = ({ trx, now }: Pick<TCtx, "trx" | "now">) =>
  trx.selectFrom("products as p").select((eb) => [
    "p.id",
    "p.name",
    "p.kind",
    "p.container_type as containerType",
    "p.parent_id as parentId",
    "p.variation_label as variationLabel",
    "p.active",
    "p.created_at as createdAt",
    "p.updated_at as updatedAt",
    priceAt(eb.ref("p.id"), now).$asScalar().as("currentPrice"),
    jsonArrayFrom(
      eb
        .selectFrom("prices as upcoming")
        .select((inner) => ["upcoming.amount", isoText(inner.ref("upcoming.effective_from")).as("effectiveFrom")])
        .whereRef("upcoming.product_id", "=", "p.id")
        .where("upcoming.effective_from", ">", now)
        .orderBy("upcoming.effective_from")
    ).as("upcomingPrices"),
  ]);
