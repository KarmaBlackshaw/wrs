import type { TMaintenanceStatus } from "@wrs/contract/maintenance";
import { sql, type Expression } from "kysely";

type TMaintenanceMeasures = {
  lastAt: Expression<Date | null>;
  litersSince: Expression<number | null>;
  daysSince: Expression<number | null>;
  intervalLiters: Expression<number | null>;
  intervalDays: Expression<number | null>;
};

export const maintenanceStatus = ({ lastAt, litersSince, daysSince, intervalLiters, intervalDays }: TMaintenanceMeasures) => {
  const litersRatio = sql<number>`coalesce(${litersSince}::numeric / nullif(${intervalLiters}, 0), 0)`;
  const daysRatio = sql<number>`coalesce(${daysSince}::numeric / nullif(${intervalDays}, 0), 0)`;
  const ratio = sql<number>`greatest(${litersRatio}, ${daysRatio})`;

  return sql<TMaintenanceStatus>`case when ${lastAt} is null or ${ratio} >= 1 then 'overdue' when ${ratio} >= 0.8 then 'due' else 'ok' end`;
};
