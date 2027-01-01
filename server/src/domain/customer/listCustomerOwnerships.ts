import type { TCustomerOwnershipListQuery } from "@wrs/contract/customer";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { readCustomer } from "./readCustomer.ts";

export const listCustomerOwnerships = async (ctx: TCtx, { id, query }: { id: string | null; query: TCustomerOwnershipListQuery }) => {
  const customer = await readCustomer(ctx, id);

  const rows = ctx.trx
    .selectFrom("customer_ownerships as o")
    .leftJoin("employees as r", "r.id", "o.rider_id")
    .innerJoin("employees as b", "b.id", "o.by_employee_id")
    .select((eb) => [
      "o.id",
      "o.customer_id as customerId",
      "o.event",
      "o.rider_id as riderId",
      sql<string | null>`${eb.ref("r.first_name")} || ' ' || ${eb.ref("r.last_name")}`.as("riderName"),
      "o.by_employee_id as byId",
      "b.first_name as byFirstName",
      "b.last_name as byLastName",
      "o.created_at as createdAt",
    ])
    .where("o.customer_id", "=", customer.id)
    .orderBy("o.created_at", "desc")
    .orderBy("o.id", "desc");

  const { items, ...totals } = await readPage(ctx.trx, { rows, page: query.page, pageSize: query.pageSize });

  return {
    ...totals,
    items: items.map(({ byFirstName, byLastName, createdAt, ...ownership }) => ({
      ...ownership,
      byName: toFullName({ firstName: byFirstName, lastName: byLastName }),
      createdAt: createdAt.toISOString(),
    })),
  };
};
