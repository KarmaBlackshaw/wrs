import type { TSettingKey, TSettingValues } from "@wrs/contract/setting";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertSettingOptions<K extends TSettingKey> = { db: Kysely<TDatabase>; key: K; value: TSettingValues[K]; effectiveFrom?: string };

export const insertSetting = async <K extends TSettingKey>({ db, key, value, effectiveFrom = "2026-01-01T00:00:00Z" }: TInsertSettingOptions<K>) => {
  await db
    .insertInto("settings")
    .values({ key, value: JSON.stringify(value), effective_from: effectiveFrom })
    .execute();
};
