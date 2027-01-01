import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { waiverRequestNotFound } from "../../lib/errors/waiverRequestNotFound.ts";

export const lockPendingWaiverRequest = async (trx: Transaction<TDatabase>, id: string | null) => {
  const request = await trx
    .selectFrom("approval_requests")
    .select(["id", "customer_id as customerId", "status"])
    .where("id", "=", id)
    .where("kind", "=", "waiver")
    .forUpdate()
    .executeTakeFirst();

  if (!request) {
    throw waiverRequestNotFound();
  }

  if (request.status !== "pending") {
    throw new DomainError({
      statusCode: 409,
      code: "approval.not_pending",
      message: "This request has already been decided.",
      details: { status: request.status },
    });
  }

  return { id: request.id, customerId: request.customerId };
};
