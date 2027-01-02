import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertContainerCountOptions = {
  db: Kysely<TDatabase>;
  date: string;
  containerType: string;
  full: number;
  empty: number;
  expectedFull: number;
  expectedEmpty: number;
  createdBy: string;
};

export const insertContainerCount = async (options: TInsertContainerCountOptions) => {
  const { db, date, containerType, full, empty, expectedFull, expectedEmpty, createdBy } = options;

  await db
    .insertInto("container_counts")
    .values({
      id: randomUUID(),
      date,
      container_type: containerType,
      full,
      empty,
      expected_full: expectedFull,
      expected_empty: expectedEmpty,
      created_by: createdBy,
      created_at: "2026-01-01T00:00:00Z",
    })
    .execute();
};
