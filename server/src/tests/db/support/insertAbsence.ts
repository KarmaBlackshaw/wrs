import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertAbsenceOptions = { db: Kysely<TDatabase>; id: string; employeeId: string; from: string; to: string };

export const insertAbsence = async ({ db, id, employeeId, from, to }: TInsertAbsenceOptions) => {
  await db.insertInto("absences").values({ id, employee_id: employeeId, from, to, created_by: employeeId, created_at: "2026-06-01T00:00:00Z" }).execute();
};
