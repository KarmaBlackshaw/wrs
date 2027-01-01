import type { TDueStatus } from "@wrs/contract/customer";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { settingAt } from "../setting/settingAt.ts";

export const selectLabTests = (trx: Transaction<TDatabase>, now: Date) => {
  const today = manilaDate(now);
  const reminderDays = sql<number>`coalesce((${settingAt("labTest.reminderDays", now)} #>> '{}')::integer, 0)`;

  return trx
    .selectFrom("lab_tests as l")
    .innerJoin("employees as e", "e.id", "l.created_by")
    .select((eb) => {
      const latest = eb
        .selectFrom("lab_tests as latest")
        .select("latest.id")
        .whereRef("latest.type", "=", "l.type")
        .where("latest.date", "<=", today)
        .orderBy("latest.date", "desc")
        .orderBy("latest.created_at", "desc")
        .orderBy("latest.id", "desc")
        .limit(1);

      return [
        "l.id",
        "l.type",
        "l.date",
        "l.result",
        "l.file_id as fileId",
        "l.next_due as nextDue",
        sql<TDueStatus | null>`case when ${eb.ref("l.id")} is distinct from ${latest} then null when ${eb.ref("l.next_due")} < ${today} then 'overdue' when ${eb.ref("l.next_due")} - ${reminderDays} <= ${today} then 'due' else 'not_due' end`.as(
          "dueStatus"
        ),
        "l.created_by as createdBy",
        "e.first_name as firstName",
        "e.last_name as lastName",
        "l.created_at as createdAt",
        "l.updated_at as updatedAt",
      ];
    });
};
