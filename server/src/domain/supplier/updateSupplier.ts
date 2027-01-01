import type { TSupplierUpdate } from "@wrs/contract/supplier";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { supplierNotFound } from "../../lib/errors/supplierNotFound.ts";
import { emptyToNull } from "../../lib/strings/emptyToNull.ts";
import { readSupplier } from "./readSupplier.ts";

export const updateSupplier = async ({ trx }: TCtx, { id, body }: { id: string | null; body: TSupplierUpdate }) => {
  const supplier = await trx.selectFrom("suppliers").select(["id", "name"]).where("id", "=", id).forUpdate().executeTakeFirst();

  if (!supplier) {
    throw supplierNotFound(id);
  }

  await trx
    .updateTable("suppliers")
    .set({
      name: body.name ?? supplier.name,
      contact_name: emptyToNull(body.contactName),
      phone: emptyToNull(body.phone),
      email: emptyToNull(body.email),
      terms: emptyToNull(body.terms),
      active: body.active,
    })
    .where("id", "=", supplier.id)
    .execute();

  return readSupplier(trx, supplier.id);
};
