import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { voidNotFound } from "../../lib/errors/voidNotFound.ts";
import { selectVoids } from "./selectVoids.ts";
import { toVoid } from "./toVoid.ts";

export const readVoid = async (trx: Transaction<TDatabase>, id: string) => {
  const row = await selectVoids(trx).where("v.id", "=", id).executeTakeFirst();

  if (!row) {
    throw voidNotFound();
  }

  return toVoid(row);
};
