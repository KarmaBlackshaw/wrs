import type { TCustomerStatus } from "@wrs/contract/customer";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertNamedCustomerOptions = {
  db: Kysely<TDatabase>;
  id: string;
  firstName: string;
  lastName: string;
  phone?: string;
  status?: TCustomerStatus;
  creditLimit?: number;
};

export const insertNamedCustomer = async ({ db, id, firstName, lastName, phone = id.slice(-12), status, creditLimit }: TInsertNamedCustomerOptions) => {
  await db
    .insertInto("customers")
    .values({
      id,
      first_name: firstName,
      last_name: lastName,
      phone,
      address: "Purok 1",
      status,
      credit_limit: creditLimit,
      created_at: "2026-01-02T03:04:05.006Z",
      updated_at: "2026-01-03T04:05:06.007Z",
    })
    .execute();
};
