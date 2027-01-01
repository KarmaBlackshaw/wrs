import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { waiverRequestNotFound } from "../../lib/errors/waiverRequestNotFound.ts";

export const readWaiverRequest = async (trx: Transaction<TDatabase>, id: string) => {
  const row = await trx
    .selectFrom("approval_requests as a")
    .innerJoin("customers as c", "c.id", "a.customer_id")
    .innerJoin("employees as requester", "requester.id", "a.requested_by")
    .leftJoin("employees as decider", "decider.id", "a.decided_by")
    .select((eb) => [
      "a.id",
      "a.customer_id as customerId",
      sql<string>`${eb.ref("c.first_name")} || ' ' || ${eb.ref("c.last_name")}`.as("customerName"),
      "a.requested_by as requestedById",
      sql<string>`${eb.ref("requester.first_name")} || ' ' || ${eb.ref("requester.last_name")}`.as("requestedByName"),
      "a.status",
      "a.decision_reason as decisionReason",
      sql<string | null>`${eb.ref("decider.first_name")} || ' ' || ${eb.ref("decider.last_name")}`.as("decidedByName"),
      "a.decided_at as decidedAt",
      "a.created_at as createdAt",
    ])
    .where("a.id", "=", id)
    .where("a.kind", "=", "waiver")
    .executeTakeFirst();

  if (!row) {
    throw waiverRequestNotFound();
  }

  return { ...row, decidedAt: row.decidedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString() };
};
