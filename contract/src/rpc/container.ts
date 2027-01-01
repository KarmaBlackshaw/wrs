import { z } from "zod";
import { pageOf } from "../common.ts";
import {
  containerCountBodySchema,
  containerCountListQuerySchema,
  holdingListQuerySchema,
  movementCreateSchema,
  movementListQuerySchema,
  storedContainerCountSchema,
  storedContainerMovementSchema,
  storedHoldingSchema,
} from "../container.ts";
import { queryArgs } from "./args.ts";

export const containerRpc = {
  list_holdings: { args: queryArgs(holdingListQuerySchema), result: pageOf(storedHoldingSchema) },
  list_movements: { args: queryArgs(movementListQuerySchema), result: pageOf(storedContainerMovementSchema) },
  create_movement: { args: z.strictObject({ body: movementCreateSchema }), result: storedContainerMovementSchema },
  list_counts: { args: queryArgs(containerCountListQuerySchema), result: pageOf(storedContainerCountSchema) },
  create_counts: { args: z.strictObject({ body: containerCountBodySchema }), result: z.array(storedContainerCountSchema) },
};
