import { settingValueSchemas, type TSettingKey, type TSettingValues } from "@wrs/contract/setting";
import type { Transaction } from "kysely";
import type { z } from "zod";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

const SETTING_SCHEMAS: { [K in TSettingKey]: z.ZodType<TSettingValues[K]> } = settingValueSchemas;

export const readSettingAt = async <K extends TSettingKey>(trx: Transaction<TDatabase>, { key, at }: { key: K; at: Date }) => {
  const setting = await trx
    .selectFrom("settings")
    .select("value")
    .where("key", "=", key)
    .where("effective_from", "<=", at)
    .orderBy("effective_from", (order) => order.desc())
    .limit(1)
    .executeTakeFirst();

  if (!setting) {
    throw new DomainError({ statusCode: 422, code: "setting.not_set", message: `Setting ${key} is not set.`, details: { key } });
  }

  return SETTING_SCHEMAS[key].parse(setting.value);
};
