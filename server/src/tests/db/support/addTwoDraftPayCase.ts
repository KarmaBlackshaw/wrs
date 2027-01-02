import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { addWorkedPayCase } from "./addWorkedPayCase.ts";
import { insertPayPlan } from "./insertPayPlan.ts";
import type { toPayRunCalls } from "./toPayRunCalls.ts";

export const addTwoDraftPayCase = async ({ db, calls }: { db: Kysely<TDatabase>; calls: ReturnType<typeof toPayRunCalls> }) => {
  const payCase = await addWorkedPayCase(db);
  const { employeeId } = payCase;
  await db.updateTable("pay_plans").set({ effective_to: "2026-06-07" }).where("employee_id", "=", employeeId).execute();

  await insertPayPlan({
    db,
    employeeId,
    frequency: "monthly",
    rateBasis: "per_period",
    baseRate: 200_000,
    deductionCapPct: 37,
    effectiveFrom: "2026-06-08",
  });

  const weekly = await calls.create({ frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  const monthly = await calls.create({ frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });

  return { ...payCase, weeklyId: weekly.id, monthlyId: monthly.id };
};
