import { SETUP_TIME } from "./setupTime.ts";
import { toStockProductId } from "./toStockProductId.ts";

type TStockProductSetup = { n: number; name?: string; parent?: number; label?: string; isActive?: boolean; createdAt?: string };

export const toStockProductStatement = ({ n, name = `Good ${n}`, parent, label, isActive = true, createdAt = SETUP_TIME }: TStockProductSetup) =>
  `insert into public.products (id, created_at, updated_at, name, kind, parent_id, variation_label, active)
    values ('${toStockProductId(n)}', '${createdAt}', '${createdAt}', '${name}', 'other',
      ${parent === undefined ? "null" : `'${toStockProductId(parent)}'`}, ${label === undefined ? "null" : `'${label}'`}, ${isActive})`;
