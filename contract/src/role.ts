import { z } from "zod";
import { idSchema, isoDateTimeSchema, pageQuerySchema } from "./common.ts";
import { permissionSchema } from "./permission.ts";

export const builtinRoleSchema = z.enum(["owner", "cashier", "rider", "washer", "helper"]);

export const roleRefSchema = z.object({ id: idSchema, name: z.string() });

export const roleSummarySchema = roleRefSchema.extend({
  isBuiltin: z.boolean(),
  permissionCount: z.number().int(),
  employeeCount: z.number().int(),
});

export const roleDetailSchema = roleRefSchema.extend({
  isBuiltin: z.boolean(),
  permissions: z.array(permissionSchema),
  employeeCount: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const roleListQuerySchema = pageQuerySchema;

export const roleBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  permissions: z.array(permissionSchema),
});

export const roleUpdateSchema = roleBodySchema.partial();

export type TBuiltinRole = z.infer<typeof builtinRoleSchema>;
export type TRoleRef = z.infer<typeof roleRefSchema>;
export type TRoleSummary = z.infer<typeof roleSummarySchema>;
export type TRoleDetail = z.infer<typeof roleDetailSchema>;
export type TRoleListQuery = z.infer<typeof roleListQuerySchema>;
export type TRoleBody = z.infer<typeof roleBodySchema>;
export type TRoleUpdate = z.infer<typeof roleUpdateSchema>;
