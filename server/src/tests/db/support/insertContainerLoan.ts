import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertMovementRow } from "./insertMovementRow.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertContainerLoanOptions = { db: Kysely<TDatabase>; customerId: string; containerType: string; qty: number; isFull?: boolean };

export const insertContainerLoan = async ({ db, customerId, containerType, qty, isFull = true }: TInsertContainerLoanOptions) => {
  const createdBy = await readEmployeeId({ db, username: "owner" });
  await insertMovementRow({ db, createdBy, type: "to_customer", containerType, qty, isFull, from: "external", to: "customer", customerId });
};
