import { z } from "zod";
import { containerTypeCodeSchema, containerTypeUpdateSchema, storedContainerTypeSchema } from "../container.ts";
import { noArgsSchema } from "./args.ts";

export const containerTypeRpc = {
  list_container_types: { args: noArgsSchema, result: z.array(storedContainerTypeSchema) },
  update_container_type: { args: z.strictObject({ code: containerTypeCodeSchema, body: containerTypeUpdateSchema }), result: storedContainerTypeSchema },
};
