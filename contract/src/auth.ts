import { z } from "zod";
import { idSchema } from "./common.ts";
import { permissionSchema } from "./permission.ts";
import { roleRefSchema } from "./role.ts";

export const workspaceSchema = z.enum(["owner", "cashier", "rider", "staff"]);
export const loginBodySchema = z.object({
  username: z
    .string()
    .min(1)
    .refine((username) => !username.includes("\0")),
  password: z.string().min(1),
});

export const meSchema = z.object({
  id: idSchema,
  username: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string().nullable(),
  role: roleRefSchema,
  permissions: z.array(permissionSchema),
  workspaces: z.array(workspaceSchema),
});

export type TWorkspace = z.infer<typeof workspaceSchema>;
export type TLoginBody = z.infer<typeof loginBodySchema>;
export type TMe = z.infer<typeof meSchema>;
