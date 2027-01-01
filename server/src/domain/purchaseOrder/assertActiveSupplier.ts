import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

export const assertActiveSupplier = async (trx: Transaction<TDatabase>, supplierId: string) => {
  const supplier = await trx.selectFrom("suppliers").select("active").where("id", "=", supplierId).executeTakeFirst();

  if (!supplier) {
    throw referenceNotFound({ message: "Supplier not found.", field: "supplierId" });
  }

  if (!supplier.active) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "This supplier is inactive.", details: { field: "supplierId" } });
  }
};
