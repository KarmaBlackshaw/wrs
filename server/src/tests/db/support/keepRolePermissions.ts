import type { Kysely } from "kysely";
import { onTestFinished } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";

type TKeepOptions = { db: Kysely<TDatabase>; roleId: string };

export const keepRolePermissions = async ({ db, roleId }: TKeepOptions) => {
  const held = await db.selectFrom("role_permissions").selectAll().where("role_id", "=", roleId).execute();

  onTestFinished(async () => {
    await db.deleteFrom("role_permissions").where("role_id", "=", roleId).execute();
    await db.insertInto("role_permissions").values(held).execute();
  });
};
