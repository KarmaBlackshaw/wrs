import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const readShortageMarks = (db: Kysely<TDatabase>, shortageId: string) =>
  db
    .selectFrom("shortages")
    .select([
      "excluded_run_id as excludedRunId",
      "exclusion_reason as exclusionReason",
      "dismissed_at as dismissedAt",
      "dismiss_reason as dismissReason",
      "dismissed_by as dismissedById",
      "deducted_run_id as deductedRunId",
    ])
    .where("id", "=", shortageId)
    .executeTakeFirstOrThrow();
