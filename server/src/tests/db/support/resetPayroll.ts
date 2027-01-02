import type { TSettingKey } from "@wrs/contract/setting";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertSetting } from "./insertSetting.ts";

const PAY_KEYS: readonly TSettingKey[] = ["pay.deductionCapPct", "pto.daysPerYear", "rider.dailyQuota", "rider.incentivePerContainer"];
const EFFECTIVE_FROM = "2025-01-01T00:00:00Z";

export const resetPayroll = async (db: Kysely<TDatabase>) => {
  await db.deleteFrom("pay_line_adjustments").execute();
  await db.deleteFrom("shortages").execute();
  await db.deleteFrom("installments").execute();
  await db.deleteFrom("loans").execute();
  await db.deleteFrom("pay_lines").execute();
  await db.deleteFrom("pay_runs").execute();
  await db.deleteFrom("pay_plans").execute();
  await db.deleteFrom("settings").where("key", "in", PAY_KEYS).execute();
  await insertSetting({ db, key: "pay.deductionCapPct", value: 30, effectiveFrom: EFFECTIVE_FROM });
  await insertSetting({ db, key: "pto.daysPerYear", value: 5, effectiveFrom: EFFECTIVE_FROM });
  await insertSetting({ db, key: "rider.dailyQuota", value: 100, effectiveFrom: EFFECTIVE_FROM });
  await insertSetting({ db, key: "rider.incentivePerContainer", value: 500, effectiveFrom: EFFECTIVE_FROM });
};
