import type { selectMaintenance } from "./selectMaintenance.ts";

type TMaintenanceRow = Awaited<ReturnType<ReturnType<typeof selectMaintenance>["executeTakeFirstOrThrow"]>>;

export const toMaintenanceItem = ({ lastAt, ...row }: TMaintenanceRow) => ({ ...row, lastReplacedAt: lastAt?.toISOString() ?? null });
