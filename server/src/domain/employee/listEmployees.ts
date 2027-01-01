import type { TEmployeeListQuery } from "@wrs/contract/employee";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectEmployees } from "./selectEmployees.ts";
import { toEmployee } from "./toEmployee.ts";

export const listEmployees = async ({ trx }: TCtx, { query: { page, pageSize, q, roleId, active } }: { query: TEmployeeListQuery }) => {
  const rows = selectEmployees(trx)
    .where((eb) =>
      eb.and([
        matchesSearch(q, [sql<string>`e.first_name || ' ' || e.last_name`, eb.ref("e.username"), eb.ref("e.phone")]),
        ...(roleId ? [eb("e.role_id", "=", roleId)] : []),
        ...(active && active !== "all" ? [eb("e.active", "=", active === "active")] : []),
      ])
    )
    .orderBy("e.last_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.first_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.id");

  const { items, ...totals } = await readPage(trx, { rows, page, pageSize });

  return { ...totals, items: items.map(toEmployee) };
};
