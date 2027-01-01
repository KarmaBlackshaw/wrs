import type { TCustomerType } from "@wrs/contract/pricing";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TInsertCustomerOptions = { db: Kysely<TDatabase>; id: string; customerType?: TCustomerType };

export const insertCustomer = async ({ db, id, customerType }: TInsertCustomerOptions) => {
  await db
    .insertInto("customers")
    .values({
      id,
      first_name: "Ana",
      last_name: "Cruz",
      phone: id.slice(-12),
      address: "Purok 1",
      customer_type: customerType,
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    })
    .execute();
};
