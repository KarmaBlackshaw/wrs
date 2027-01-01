import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const findCustomerIdByPhone = async (trx: Transaction<TDatabase>, phone: string) => {
  const customer = await trx.selectFrom("customers").select("id").where("phone", "=", phone).executeTakeFirst();

  return customer?.id;
};
