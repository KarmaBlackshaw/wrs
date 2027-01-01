import { z } from "zod";
import { pageOf } from "../common.ts";
import { meterReadingBodySchema, meterReadingListQuerySchema, meterReadingSchema } from "../maintenance.ts";
import { queryArgs } from "./args.ts";

export const meterReadingRpc = {
  list_meter_readings: { args: queryArgs(meterReadingListQuerySchema), result: pageOf(meterReadingSchema) },
  create_meter_reading: { args: z.strictObject({ body: meterReadingBodySchema }), result: meterReadingSchema },
};
