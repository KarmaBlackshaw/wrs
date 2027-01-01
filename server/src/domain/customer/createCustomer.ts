import { randomUUID } from "node:crypto";
import { customerCreateSchema } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerDuplicatePhone } from "../../lib/errors/customerDuplicatePhone.ts";
import { roleForbidden } from "../../lib/errors/roleForbidden.ts";
import type { TReadBody } from "../../lib/validation/toBodyReader.ts";
import { assertCustomerNameIsFree } from "./assertCustomerNameIsFree.ts";
import { assertEligibleRiders } from "./assertEligibleRiders.ts";
import { findCustomerIdByPhone } from "./findCustomerIdByPhone.ts";
import { readCustomer } from "./readCustomer.ts";
import { recordOwnership } from "./recordOwnership.ts";

export const createCustomer = async (ctx: TCtx, { readBody }: { readBody: TReadBody }) => {
  const { trx, workspace, now, can } = ctx;

  if (workspace === "rider") {
    throw roleForbidden();
  }

  const { id, firstName, lastName, phone, address, riderId, deliveryIntervalDays, allowDuplicateName } = readBody(customerCreateSchema);
  const existingId = await findCustomerIdByPhone(trx, phone);

  if (existingId) {
    throw customerDuplicatePhone(existingId);
  }

  if (!allowDuplicateName) {
    await assertCustomerNameIsFree(trx, { firstName, lastName });
  }

  const isOwnerPath = workspace === "owner" && can("sales.customers_manage");
  const assignedRiderId = isOwnerPath ? (riderId ?? null) : null;

  if (assignedRiderId) {
    await assertEligibleRiders(trx, { riderIds: [assignedRiderId], field: "riderId" });
  }

  const created = await trx
    .insertInto("customers")
    .values({
      id: id ?? randomUUID(),
      first_name: firstName,
      last_name: lastName,
      phone,
      address,
      rider_id: assignedRiderId,
      delivery_interval_days: deliveryIntervalDays ?? null,
      status: isOwnerPath ? "active" : "pending",
      created_at: now,
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  await recordOwnership(ctx, { customerId: created.id, event: "created", riderId: assignedRiderId });

  return readCustomer(ctx, created.id);
};
