import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertDrawerSession } from "./insertDrawerSession.ts";

type TResetCounterOptions = { db: Kysely<TDatabase>; owner: { id: string }; cashier: { id: string } };

export const resetCounter = async ({ db, owner, cashier }: TResetCounterOptions) => {
  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  await db.deleteFrom("container_movements").execute();

  const ownerDrawerId = randomUUID();
  const cashierDrawerId = randomUUID();
  await insertDrawerSession({ db, id: ownerDrawerId, cashierId: owner.id, openingCash: 1000 });
  await insertDrawerSession({ db, id: cashierDrawerId, cashierId: cashier.id });

  return { ownerDrawerId, cashierDrawerId };
};
