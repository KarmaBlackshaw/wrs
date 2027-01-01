import type { TSettingKey } from "@wrs/contract/setting";
import { expressionBuilder, sql, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const settingAt = (key: TSettingKey, at: Date | Expression<Date>) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("settings as setting")
    .select("setting.value")
    .where("setting.key", "=", key)
    .where("setting.effective_from", "<=", sql<Date>`date_trunc('milliseconds', ${at}::timestamptz)`)
    .orderBy("setting.effective_from", (order) => order.desc())
    .limit(1);
