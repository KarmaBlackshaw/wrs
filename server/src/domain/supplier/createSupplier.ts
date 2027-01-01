import { randomUUID } from "node:crypto";
import type { TSupplierCreate } from "@wrs/contract/supplier";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { emptyToNull } from "../../lib/strings/emptyToNull.ts";
import { readSupplier } from "./readSupplier.ts";

export const createSupplier = async ({ trx, now }: TCtx, { body }: { body: TSupplierCreate }) => {
  const id = randomUUID();

  await trx
    .insertInto("suppliers")
    .values({
      id,
      created_at: now,
      name: body.name,
      contact_name: emptyToNull(body.contactName),
      phone: emptyToNull(body.phone),
      email: emptyToNull(body.email),
      terms: emptyToNull(body.terms),
      active: body.active,
    })
    .execute();

  return readSupplier(trx, id);
};
