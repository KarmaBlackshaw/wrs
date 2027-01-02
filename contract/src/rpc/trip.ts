import { z } from "zod";
import { pageOf } from "../common.ts";
import { loadOutBodySchema, receiveBodySchema, tripDetailSchema, tripListQuerySchema, tripSchema } from "../trip.ts";
import { lookupIdSchema, queryArgs, wholeList } from "./args.ts";

const loadOutArgs = loadOutBodySchema.extend({ lines: wholeList(loadOutBodySchema.shape.lines) });
const receiveArgs = receiveBodySchema.extend({ lines: wholeList(receiveBodySchema.shape.lines) });

export const tripRpc = {
  list_trips: { args: queryArgs(tripListQuerySchema), result: pageOf(tripSchema) },
  get_trip: { args: z.strictObject({ id: lookupIdSchema }), result: tripDetailSchema },
  load_out_trip: { args: z.strictObject({ body: loadOutArgs }), result: tripDetailSchema },
  receive_trip: { args: z.strictObject({ id: lookupIdSchema, body: receiveArgs }), result: tripDetailSchema },
  reconcile_trip: { args: z.strictObject({ id: lookupIdSchema }), result: tripDetailSchema },
};
