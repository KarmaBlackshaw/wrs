import type { TCustomerUpdate, TOwnershipEvent } from "@wrs/contract/customer";
import { isEarlyRelease } from "@wrs/contract/rules/isEarlyRelease";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";
import { customerDuplicatePhone } from "../../lib/errors/customerDuplicatePhone.ts";
import { assertEligibleRider } from "./assertEligibleRider.ts";
import { findCustomerIdByPhone } from "./findCustomerIdByPhone.ts";
import { lockCustomer } from "./lockCustomer.ts";
import { readCustomer } from "./readCustomer.ts";
import { recordOwnership } from "./recordOwnership.ts";

export const updateCustomer = async (ctx: TCtx, { id, body }: { id: string | null; body: TCustomerUpdate }) => {
  const { trx, now } = ctx;
  const { firstName, lastName, phone, address, riderId, deliveryIntervalDays } = body;
  const customer = await lockCustomer(trx, id);

  if (phone !== undefined) {
    const existingId = await findCustomerIdByPhone(trx, phone);

    if (existingId && existingId !== customer.id) {
      throw customerDuplicatePhone(existingId);
    }
  }

  const isRiderChange = riderId !== undefined && (riderId?.toLowerCase() ?? null) !== customer.riderId;

  if (isRiderChange && riderId) {
    await assertEligibleRider(trx, riderId);
  }

  let event: TOwnershipEvent | undefined;

  if (isRiderChange) {
    if (riderId) {
      event = customer.riderId ? "reassigned" : "assigned";
    } else {
      const current = await readCustomer(ctx, customer.id);
      event = isEarlyRelease(current, toManilaIsoDate(now)) ? "released_early" : "released";
    }
  }

  const isAnyFieldSent = isRiderChange || [firstName, lastName, phone, address, deliveryIntervalDays].some((value) => value !== undefined);

  if (isAnyFieldSent) {
    await trx
      .updateTable("customers")
      .set({
        first_name: firstName,
        last_name: lastName,
        phone,
        address,
        delivery_interval_days: deliveryIntervalDays,
        rider_id: isRiderChange ? riderId : undefined,
      })
      .where("id", "=", customer.id)
      .execute();
  }

  if (event) {
    await recordOwnership(ctx, { customerId: customer.id, event, riderId: riderId ?? null });
  }

  return readCustomer(ctx, customer.id);
};
