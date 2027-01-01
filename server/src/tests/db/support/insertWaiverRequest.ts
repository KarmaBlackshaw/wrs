import type { TWaiverRequestStatus } from "@wrs/contract/customer";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertWaiverRequestOptions = {
  db: Kysely<TDatabase>;
  id: string;
  customerId: string;
  requestedBy: string;
  status?: TWaiverRequestStatus;
  createdAt?: string;
};

export const insertWaiverRequest = async ({ db, id, customerId, requestedBy, status, createdAt = "2026-06-01T00:00:00Z" }: TInsertWaiverRequestOptions) => {
  await db
    .insertInto("approval_requests")
    .values({ id, kind: "waiver", customer_id: customerId, requested_by: requestedBy, status, created_at: createdAt })
    .execute();
};
