import type { TSettingKey } from "@wrs/contract/setting";
import { DomainError } from "./domainError.ts";

export const settingNotSet = (key: TSettingKey) =>
  new DomainError({ statusCode: 422, code: "setting.not_set", message: `Setting ${key} is not set.`, details: { key } });
