import { SETUP_TIME } from "./setupTime.ts";
import { toCategoryId } from "./toCategoryId.ts";

export const toCategoryStatement = (n: number, name: string, parent?: number) =>
  `insert into public.receipt_categories (id, created_at, updated_at, parent_id, name)
    values ('${toCategoryId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', ${parent == null ? "null" : `'${toCategoryId(parent)}'`}, '${name}')`;
