import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";

export type TRecordAccess = { access: "none" | "view" | "edit"; canManage: boolean };

type TTarget = { recordType: string; recordId: string };

export const readRecordAccess = async (ctx: TCtx, { recordType, recordId }: TTarget): Promise<TRecordAccess> => {
  const config = await ctx.trx.selectFrom("attachment_record_types").selectAll().where("record_type", "=", recordType).executeTakeFirst();

  if (!config) {
    return { access: "none", canManage: false };
  }

  const held: readonly string[] = ctx.actor.permissions;
  const hasAny = (codes: string[]) => codes.some((code) => held.includes(code));
  const canManage = hasAny(config.manage_permissions);

  if (!ctx.actor.isActive) {
    return { access: "none", canManage: false };
  }

  const ownerColumn = config.owner_column === null ? sql`null::uuid` : sql.id(config.owner_column);

  const { rows } = await sql<{ ownerId: string | null }>`
    select ${ownerColumn} as "ownerId" from ${sql.table(config.record_table)} where id = ${recordId}
  `.execute(ctx.trx);
  const [record] = rows;

  if (!record) {
    return { access: "none", canManage };
  }

  const isSelf = config.owner_column !== null && record.ownerId === ctx.actor.id;

  if (hasAny(config.edit_permissions) || (isSelf && config.self_can_edit)) {
    return { access: "edit", canManage };
  }

  if (hasAny(config.view_permissions) || isSelf) {
    return { access: "view", canManage };
  }

  return { access: "none", canManage };
};
