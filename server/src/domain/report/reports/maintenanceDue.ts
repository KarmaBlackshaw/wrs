import { MAINTENANCE_STATUS_LABEL } from "@wrs/contract/labels/maintenance";
import { selectMaintenance } from "../../maintenance/selectMaintenance.ts";
import { toMaintenanceItem } from "../../maintenance/toMaintenanceItem.ts";
import { defineReport } from "../defineReport.ts";

export const maintenanceDue = defineReport({
  columns: {
    item: { label: "Item", format: "text" },
    lastReplaced: { label: "Last replaced", format: "datetime" },
    litersSince: { label: "Liters since", format: "number" },
    daysSince: { label: "Days since", format: "number" },
    status: { label: "Status", format: "text" },
  },
  readRows: async ({ trx, now }, { lastMoment }) => {
    const asOf = lastMoment < now ? lastMoment : now;
    const rows = await selectMaintenance(trx, asOf).orderBy("item.createdAt").orderBy("item.consumableId").execute();

    return rows.map(toMaintenanceItem).map(({ name, lastReplacedAt, litersSince, daysSince, status }) => ({
      item: name,
      lastReplaced: lastReplacedAt,
      litersSince,
      daysSince,
      status: MAINTENANCE_STATUS_LABEL[status],
    }));
  },
});
