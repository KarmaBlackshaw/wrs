import { SETUP_TIME } from "./setupTime.ts";
import { toStockProductId } from "./toStockProductId.ts";

type TStockProductSetup = {
  n: number;
  name?: string;
  parent?: number;
  label?: string;
  containerType?: "round" | "slim";
  isActive?: boolean;
  createdAt?: string;
};

export const toStockProductStatement = ({ n, name = `Good ${n}`, parent, label, containerType, isActive = true, createdAt = SETUP_TIME }: TStockProductSetup) =>
  `insert into public.products (id, created_at, updated_at, name, kind, container_type, parent_id, variation_label, active)
    values ('${toStockProductId(n)}', '${createdAt}', '${createdAt}', '${name}', 'other', ${containerType === undefined ? "null" : `'${containerType}'`},
      ${parent === undefined ? "null" : `'${toStockProductId(parent)}'`}, ${label === undefined ? "null" : `'${label}'`}, ${isActive})`;
