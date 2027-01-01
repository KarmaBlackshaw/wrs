import { randomUUID } from "node:crypto";
import type { TDrawerCloseBody } from "@wrs/contract/drawer";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { drawerBreakdown } from "./drawerBreakdown.ts";
import { lockOpenDrawer } from "./lockOpenDrawer.ts";
import { readDrawerSession } from "./readDrawerSession.ts";

export const closeDrawer = async (ctx: TCtx, { body }: { body: TDrawerCloseBody }) => {
  const { trx, actor, now } = ctx;
  const { id } = await lockOpenDrawer(ctx);

  const { expected, variance } = await trx
    .selectFrom(drawerBreakdown(sql.val(id)).as("b"))
    .select(["b.expected", sql<number>`${body.countedCash}::bigint - b.expected`.as("variance")])
    .executeTakeFirstOrThrow();

  await trx
    .updateTable("drawer_sessions")
    .set({ closed_at: now, counted_cash: body.countedCash, expected_cash: expected, variance })
    .where("id", "=", id)
    .execute();

  if (variance < 0) {
    await trx
      .insertInto("shortages")
      .values({ id: randomUUID(), employee_id: actor.id, source: "drawer", ref_id: id, cash: -variance, containers: 0, created_at: now })
      .execute();
  }

  return readDrawerSession(trx, id);
};
