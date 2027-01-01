import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectMaintenance } from "./selectMaintenance.ts";
import { toMaintenanceItem } from "./toMaintenanceItem.ts";

export const listMaintenance = async ({ trx, now }: TCtx) => {
  const rows = await selectMaintenance(trx, now).orderBy("item.createdAt").orderBy("item.consumableId").execute();

  return rows.map(toMaintenanceItem);
};
