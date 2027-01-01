import { SETUP_TIME } from "./setupTime.ts";
import { toBusinessId } from "./toBusinessId.ts";

export const toBusinessStatement = (n: number, name: string) =>
  `insert into public.receipt_businesses (id, created_at, updated_at, name)
    values ('${toBusinessId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${name}')`;
