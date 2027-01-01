import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectConsumables } from "./selectConsumables.ts";
import { toConsumable } from "./toConsumable.ts";

export const listConsumables = async ({ trx }: TCtx) => {
  const rows = await selectConsumables(trx).orderBy("c.created_at").orderBy("c.id").execute();

  return rows.map(toConsumable);
};
