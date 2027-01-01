import type { TCustomerStatus } from "@wrs/contract/customer";
import type { TCustomerType } from "@wrs/contract/pricing";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertCustomerOptions = { db: Kysely<TDatabase>; id: string; customerType?: TCustomerType; status?: TCustomerStatus; riderId?: string };

export const insertCustomer = async ({ db, id, customerType, status, riderId }: TInsertCustomerOptions) => {
  await db
    .insertInto("customers")
    .values({
      id,
      first_name: "Ana",
      last_name: "Cruz",
      phone: id.slice(-12),
      address: "Purok 1",
      customer_type: customerType,
      status,
      rider_id: riderId,
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    })
    .execute();
};
