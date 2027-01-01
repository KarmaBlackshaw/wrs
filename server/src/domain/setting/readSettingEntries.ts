import { settingEntrySchema, settingKeys, type TSettingKey } from "@wrs/contract/setting";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";

export const readSettingEntries = async ({ trx, now }: Pick<TCtx, "trx" | "now">, keys: readonly TSettingKey[]) => {
  const rows = await trx
    .selectFrom("settings")
    .select((eb) => ["key", "value", manilaDate(eb.ref("effective_from")).as("effectiveFrom"), eb("effective_from", "<=", now).as("isInEffect")])
    .where("key", "in", keys)
    .orderBy("effective_from", (order) => order.desc())
    .execute();

  return settingKeys
    .filter((key) => keys.includes(key))
    .map((key) => {
      const history = rows.filter((row) => row.key === key);
      const current = history.find((row) => row.isInEffect);

      return settingEntrySchema.parse({
        key,
        value: current?.value ?? null,
        effectiveFrom: current?.effectiveFrom ?? null,
        history: history.map(({ value, effectiveFrom }) => ({ value, effectiveFrom })),
      });
    });
};
