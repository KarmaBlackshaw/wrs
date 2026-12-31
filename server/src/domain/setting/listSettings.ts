import { settingKeys } from "@wrs/contract/setting";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readSettingEntries } from "./readSettingEntries.ts";

export const listSettings = (ctx: TCtx) => readSettingEntries(ctx, settingKeys);
