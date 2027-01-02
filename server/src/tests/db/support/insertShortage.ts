import { randomUUID } from "node:crypto";
import type { TShortageSource } from "@wrs/contract/shortage";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertShortageOptions = {
  db: Kysely<TDatabase>;
  refId: string;
  employeeId: string;
  id?: string;
  source?: TShortageSource;
  cash?: number;
  containers?: number;
  createdAt?: string;
  dismissedAt?: string;
};

export const insertShortage = async (options: TInsertShortageOptions) => {
  const { db, refId, employeeId, id = randomUUID(), source = "trip", cash = 1, containers = 0, createdAt = "2026-03-10T09:00:00.000Z", dismissedAt } = options;

  await db
    .insertInto("shortages")
    .values({ id, employee_id: employeeId, source, ref_id: refId, cash, containers, created_at: createdAt, dismissed_at: dismissedAt })
    .execute();

  return id;
};
