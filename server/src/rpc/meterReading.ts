import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createMeterReading } from "../domain/meterReading/createMeterReading.ts";
import { listMeterReadings } from "../domain/meterReading/listMeterReadings.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const meterReadingRpc = {
  list_meter_readings: defineRpc(rpcContract.list_meter_readings, {
    access: { kind: "anyOf", permissions: ["inventory.view", "inventory.logs"] },
    handle: listMeterReadings,
  }),
  create_meter_reading: defineRpc(rpcContract.create_meter_reading, {
    access: { kind: "anyOf", permissions: ["inventory.manage", "inventory.logs"] },
    handle: createMeterReading,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
