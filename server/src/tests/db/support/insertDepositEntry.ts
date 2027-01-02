import { randomUUID } from "node:crypto";
import type { TDepositKind } from "@wrs/contract/deposit";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertDepositEntryOptions = {
  db: Kysely<TDatabase>;
  customerId: string;
  amount: number;
  containerType?: string;
  kind?: TDepositKind;
  tripId?: string;
  method?: TPaymentMethod;
  drawerSessionId?: string;
  refType?: string;
  refId?: string;
};

export const insertDepositEntry = async (options: TInsertDepositEntryOptions) => {
  const { db, customerId, amount, containerType = "round", kind = "collected", tripId, method, drawerSessionId, refType, refId } = options;
  const createdBy = await readEmployeeId({ db, username: "owner" });

  await db
    .insertInto("deposit_entries")
    .values({
      id: randomUUID(),
      customer_id: customerId,
      container_type: containerType,
      qty: 1,
      amount,
      kind,
      created_by: createdBy,
      created_at: "2026-01-01T00:00:00Z",
      trip_id: tripId,
      method,
      drawer_session_id: drawerSessionId,
      ref_type: refType,
      ref_id: refId,
    })
    .execute();
};
