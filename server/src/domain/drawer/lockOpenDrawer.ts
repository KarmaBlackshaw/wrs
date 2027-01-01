import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const lockOpenDrawer = async ({ trx, actor }: Pick<TCtx, "trx" | "actor">) => {
  const session = await trx
    .selectFrom("drawer_sessions")
    .select("id")
    .where("cashier_id", "=", actor.id)
    .where("closed_at", "is", null)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();

  if (!session) {
    throw new DomainError({ statusCode: 409, code: "drawer.not_open", message: "Open your drawer first." });
  }

  return session;
};
