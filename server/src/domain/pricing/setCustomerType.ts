import type { TCustomerTypeSet } from "@wrs/contract/pricing";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerIdNotFound } from "../../lib/errors/customerIdNotFound.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";

export const setCustomerType = async ({ trx }: TCtx, { customer_id: customerId, body }: { customer_id: string | null; body: TCustomerTypeSet }) => {
  const customer = await lockCustomer(trx, customerId, () => customerIdNotFound(customerId));

  const updated = await trx
    .updateTable("customers")
    .set({ customer_type: body.customerType })
    .where("id", "=", customer.id)
    .returning(["id as customerId", "customer_type as customerType"])
    .executeTakeFirstOrThrow();

  return updated;
};
