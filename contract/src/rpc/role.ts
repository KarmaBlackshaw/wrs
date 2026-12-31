import { z } from "zod";
import { pageOf } from "../common.ts";
import { roleBodySchema, roleListQuerySchema, roleRefSchema, roleSchema, roleUpdateSchema } from "../role.ts";
import { lookupIdSchema, noArgsSchema, queryArgs } from "./args.ts";

export const roleRpc = {
  list_roles: { args: queryArgs(roleListQuerySchema), result: pageOf(roleSchema) },
  list_role_options: { args: noArgsSchema, result: z.array(roleRefSchema) },
  get_role: { args: z.strictObject({ id: lookupIdSchema }), result: roleSchema },
  create_role: { args: z.strictObject({ body: roleBodySchema }), result: roleSchema },
  update_role: { args: z.strictObject({ id: lookupIdSchema, body: roleUpdateSchema }), result: roleSchema },
  delete_role: { args: z.strictObject({ id: lookupIdSchema }), result: z.null() },
};
