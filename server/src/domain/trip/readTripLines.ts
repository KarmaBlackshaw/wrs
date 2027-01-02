import type { TTripLine } from "@wrs/contract/trip";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { priceFor } from "../pricing/priceFor.ts";
import { deliveredByProduct } from "./deliveredByProduct.ts";

export const readTripLines = ({ trx, now }: Pick<TCtx, "trx" | "now">, tripId: string): Promise<TTripLine[]> =>
  trx
    .selectFrom("trip_lines as tl")
    .innerJoin("products as p", "p.id", "tl.product_id")
    .leftJoin(
      (eb) => deliveredByProduct(eb.val(tripId)).as("x"),
      (join) => join.onRef("x.productId", "=", "tl.product_id")
    )
    .select((eb) => {
      const delivered = eb.fn.coalesce("x.delivered", eb.lit(0));
      const emptiesCollected = eb.fn.coalesce("x.emptiesCollected", eb.lit(0));
      const expectedFull = sql<number>`greatest(0, ${eb.ref("tl.loaded")} - ${delivered})`;

      return [
        "tl.product_id as productId",
        "p.name as productName",
        eb.fn.coalesce(priceFor({ productId: eb.ref("tl.product_id"), customerId: null, qty: eb.lit(1), at: now }), eb.lit(0)).as("unitPrice"),
        "tl.loaded",
        delivered.as("delivered"),
        sql<number>`${eb.ref("tl.loaded")} - ${delivered}`.as("remaining"),
        expectedFull.as("expectedFull"),
        "tl.returned_full as returnedFull",
        emptiesCollected.as("emptiesCollected"),
        "tl.returned_empty as returnedEmpty",
        sql<number | null>`${eb.ref("tl.returned_full")} - ${expectedFull}`.as("varianceFull"),
        sql<number | null>`${eb.ref("tl.returned_empty")} - ${emptiesCollected}`.as("varianceEmpty"),
      ];
    })
    .where("tl.trip_id", "=", tripId)
    .orderBy("p.name", (order) => order.collate("und-x-icu"))
    .orderBy("tl.product_id")
    .execute();
