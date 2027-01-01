import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createSetting } from "../domain/setting/createSetting.ts";
import { listSettings } from "../domain/setting/listSettings.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const settingRpc = {
  list_settings: defineRpc(rpcContract.list_settings, {
    access: { kind: "anyOf", permissions: ["staff.settings"] },
    handle: listSettings,
  }),
  create_setting: defineRpc(rpcContract.create_setting, {
    access: { kind: "anyOf", permissions: ["staff.settings"] },
    handle: createSetting,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
