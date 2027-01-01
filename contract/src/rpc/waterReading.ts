import { z } from "zod";
import { pageOf } from "../common.ts";
import { waterReadingBodySchema, waterReadingListQuerySchema, waterReadingSchema } from "../water.ts";
import { queryArgs } from "./args.ts";

export const waterReadingRpc = {
  list_water_readings: { args: queryArgs(waterReadingListQuerySchema), result: pageOf(waterReadingSchema) },
  create_water_reading: { args: z.strictObject({ body: waterReadingBodySchema }), result: waterReadingSchema },
};
