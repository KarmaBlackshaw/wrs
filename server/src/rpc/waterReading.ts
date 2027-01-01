import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createWaterReading } from "../domain/waterReading/createWaterReading.ts";
import { listWaterReadings } from "../domain/waterReading/listWaterReadings.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const waterReadingRpc = {
  list_water_readings: defineRpc(rpcContract.list_water_readings, {
    access: { kind: "anyOf", permissions: ["inventory.view", "inventory.logs"] },
    handle: listWaterReadings,
  }),
  create_water_reading: defineRpc(rpcContract.create_water_reading, {
    access: { kind: "anyOf", permissions: ["inventory.manage", "inventory.logs"] },
    handle: createWaterReading,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
