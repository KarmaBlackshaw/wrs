import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableId } from "./toConsumableId.ts";

type TConsumableSetup = {
  n: number;
  name?: string;
  unit?: string;
  kind?: "per_unit" | "maintenance" | "general";
  reorderLevel?: number;
  intervalLiters?: number;
  intervalDays?: number;
  createdAt?: string;
};

export const toConsumableStatement = ({
  n,
  name = `Item ${n}`,
  unit = "pc",
  kind = "general",
  reorderLevel = 0,
  intervalLiters,
  intervalDays,
  createdAt = SETUP_TIME,
}: TConsumableSetup) =>
  `insert into public.consumables (id, created_at, updated_at, name, unit, kind, reorder_level, interval_liters, interval_days)
    values ('${toConsumableId(n)}', '${createdAt}', '${createdAt}', '${name}', '${unit}', '${kind}', ${reorderLevel},
      ${intervalLiters ?? "null"}, ${intervalDays ?? "null"})`;
