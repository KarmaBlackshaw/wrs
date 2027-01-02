import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertVoidOptions = {
  db: Kysely<TDatabase>;
  refType: "walk_in_sale" | "delivery";
  refId: string;
  status: "pending" | "approved" | "rejected";
};

export const insertVoid = async ({ db, refType, refId, status }: TInsertVoidOptions) => {
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await db
    .insertInto("voids")
    .values({
      id: randomUUID(),
      ref_type: refType,
      ref_id: refId,
      reason: "Wrong item",
      requested_by: ownerId,
      status,
      amount: 1,
      created_at: "2026-01-01T00:00:00Z",
    })
    .execute();
};
