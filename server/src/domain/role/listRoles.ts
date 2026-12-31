import type { TRoleListQuery } from "@wrs/contract/role";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectRoles } from "./selectRoles.ts";
import { toRole } from "./toRole.ts";

export const listRoles = async ({ trx }: TCtx, { query: { page, pageSize, q } }: { query: TRoleListQuery }) => {
  const rows = selectRoles(trx).where((eb) => matchesSearch(q, [eb.ref("r.name")]));
  const { items, ...totals } = await readPage(trx, { rows, page, pageSize });

  return { ...totals, items: items.map(toRole) };
};
