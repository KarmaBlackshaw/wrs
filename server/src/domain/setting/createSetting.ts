import type { TSettingWrite } from "@wrs/contract/setting";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readSettingEntries } from "./readSettingEntries.ts";

export const createSetting = async (ctx: TCtx, { body: { key, value, effectiveFrom } }: { body: TSettingWrite }) => {
  await ctx.trx
    .insertInto("settings")
    .values({ key, value: JSON.stringify(value), effective_from: manilaDayStart(effectiveFrom) })
    .onConflict((conflict) => conflict.columns(["key", "effective_from"]).doUpdateSet((eb) => ({ value: eb.ref("excluded.value") })))
    .execute();

  const [entry] = await readSettingEntries(ctx, [key]);

  if (!entry) {
    throw new Error("The saved setting has no entry.");
  }

  return entry;
};
