import type { TRoleBody } from "@wrs/contract/role";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readRole } from "./readRole.ts";
import { replaceRolePermissions } from "./replaceRolePermissions.ts";

export const createRole = async ({ trx, now }: TCtx, { body: { name, permissions } }: { body: TRoleBody }) => {
  const created = await trx.insertInto("roles").values({ name, created_at: now }).returning("id").executeTakeFirstOrThrow();

  await replaceRolePermissions(trx, { roleId: created.id, codes: permissions });

  return readRole(trx, created.id);
};
