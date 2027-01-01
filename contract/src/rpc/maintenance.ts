import { z } from "zod";
import { maintenanceItemSchema, maintenanceLogBodySchema } from "../maintenance.ts";
import { noArgsSchema } from "./args.ts";

export const maintenanceRpc = {
  list_maintenance: { args: noArgsSchema, result: z.array(maintenanceItemSchema) },
  create_maintenance_log: { args: z.strictObject({ body: maintenanceLogBodySchema }), result: maintenanceItemSchema },
};
