import { randomUUID } from "node:crypto";
import type { TDrawerOpenBody } from "@wrs/contract/drawer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readDrawerSession } from "./readDrawerSession.ts";

export const openDrawer = async ({ trx, actor, now }: TCtx, { body }: { body: TDrawerOpenBody }) => {
  await trx.selectFrom("employees").select("id").where("id", "=", actor.id).forUpdate().execute();

  const existing = await trx
    .selectFrom("drawer_sessions")
    .select("id")
    .where("cashier_id", "=", actor.id)
    .where("closed_at", "is", null)
    .limit(1)
    .executeTakeFirst();

  if (existing) {
    throw new DomainError({
      statusCode: 409,
      code: "drawer.open_exists",
      message: "You already have an open drawer.",
      details: { drawerSessionId: existing.id },
    });
  }

  const id = randomUUID();

  await trx.insertInto("drawer_sessions").values({ id, cashier_id: actor.id, opened_at: now, opening_cash: body.openingCash, created_at: now }).execute();

  return readDrawerSession(trx, id);
};
