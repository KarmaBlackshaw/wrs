import type { TSettingWrite } from "@wrs/contract/setting";

import { supabase, unwrap } from "@/lib/supabase";

export function listSettings(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_settings"), signal);
}

export function createSetting(body: TSettingWrite) {
  return unwrap(supabase.rpc("create_setting", { body }));
}
