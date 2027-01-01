import type { TProductListQuery } from "@wrs/contract/product";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { selectProducts } from "./selectProducts.ts";
import { toProduct } from "./toProduct.ts";

export const listProducts = async (ctx: TCtx, { query: { includeInactive } }: { query: TProductListQuery }) => {
  const shouldIncludeInactive = includeInactive === "yes";

  if (shouldIncludeInactive && !ctx.can("inventory.view")) {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can't do this." });
  }

  const rows = await selectProducts(ctx)
    .leftJoin("products as root", "root.id", "p.parent_id")
    .$if(!shouldIncludeInactive, (query) => query.where("p.active", "=", true))
    .orderBy((eb) => eb.fn.coalesce("root.created_at", "p.created_at"))
    .orderBy((eb) => eb.fn.coalesce("p.parent_id", "p.id"))
    .orderBy((eb) => eb("p.parent_id", "is not", null))
    .orderBy("p.created_at")
    .orderBy("p.id")
    .execute();

  return rows.map(toProduct);
};
