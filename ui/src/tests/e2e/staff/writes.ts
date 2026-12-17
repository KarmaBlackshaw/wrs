import type { TWriteCapture } from "../support/writes.ts";

export const WRITES: TWriteCapture[] = [
  { fixture: "water/create-washer", user: "washer", fn: "create_water_reading", args: { body: { tds: 8, ph: 7.2 } } },
  { fixture: "meter/create-helper", user: "helper", fn: "create_meter_reading", args: { body: { liters: 150000 } } },
  { fixture: "meter/below-last-helper", user: "helper", fn: "create_meter_reading", args: { body: { liters: 1 } } },
];
