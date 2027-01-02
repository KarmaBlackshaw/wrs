import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertDrawerSessionOptions = {
  db: Kysely<TDatabase>;
  id: string;
  cashierId: string;
  openedAt?: string;
  createdAt?: string;
  openingCash?: number;
  closedAt?: string;
  countedCash?: number;
  expectedCash?: number;
  variance?: number;
};

export const insertDrawerSession = async ({
  db,
  id,
  cashierId,
  openedAt = "2026-01-01T00:00:00Z",
  createdAt = openedAt,
  openingCash = 0,
  closedAt,
  countedCash,
  expectedCash,
  variance,
}: TInsertDrawerSessionOptions) => {
  await db
    .insertInto("drawer_sessions")
    .values({
      id,
      cashier_id: cashierId,
      opened_at: openedAt,
      opening_cash: openingCash,
      closed_at: closedAt,
      counted_cash: countedCash,
      expected_cash: expectedCash,
      variance,
      created_at: createdAt,
      updated_at: createdAt,
    })
    .execute();
};
