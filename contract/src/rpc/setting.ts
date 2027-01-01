import { z } from "zod";
import { settingEntrySchema, settingWriteSchema } from "../setting.ts";
import { noArgsSchema } from "./args.ts";

export const settingRpc = {
  list_settings: { args: noArgsSchema, result: z.array(settingEntrySchema) },
  create_setting: { args: z.strictObject({ body: settingWriteSchema }), result: settingEntrySchema },
};
