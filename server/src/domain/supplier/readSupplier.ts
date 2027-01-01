import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectSuppliers } from "./selectSuppliers.ts";
import { toSupplier } from "./toSupplier.ts";

export const readSupplier = async (trx: Transaction<TDatabase>, id: string) => {
  const row = await selectSuppliers(trx).where("s.id", "=", id).executeTakeFirstOrThrow();

  return toSupplier(row);
};
