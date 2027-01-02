import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertCustomer } from "./insertCustomer.ts";

type TInsertBuyerOptions = { db: Kysely<TDatabase>; isWaived?: boolean; isCreditEnabled?: boolean; creditLimit?: number };

export const insertBuyer = async ({ db, isWaived = false, isCreditEnabled = false, creditLimit }: TInsertBuyerOptions) => {
  const id = randomUUID();
  await insertCustomer({ db, id });

  await db
    .updateTable("customers")
    .set({ deposit_waived: isWaived, credit_enabled: isCreditEnabled, credit_limit: creditLimit })
    .where("id", "=", id)
    .execute();

  return id;
};
