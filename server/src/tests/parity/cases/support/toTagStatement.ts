import { SETUP_TIME } from "./setupTime.ts";
import { toTagId } from "./toTagId.ts";

export const toTagStatement = (n: number, name: string) =>
  `insert into public.receipt_tags (id, created_at, updated_at, name)
    values ('${toTagId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${name}')`;
