import type { TSettingWrite } from "@wrs/contract/setting";

import { callRpc } from "@/lib/api/callRpc";

export function listSettings(signal?: AbortSignal) {
  return callRpc("list_settings", {}, { signal });
}

export function createSetting(body: TSettingWrite) {
  return callRpc("create_setting", { body });
}
