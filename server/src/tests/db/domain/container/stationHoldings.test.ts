import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { stationHoldings } from "../../../../domain/container/stationHoldings.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const MOMENT = "2026-03-01T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const readHoldings = (asOf?: string) => {
  const moment = asOf === undefined ? undefined : sql<Date>`${asOf}::timestamptz`;

  return seeded.db.selectFrom(stationHoldings(moment).as("h")).selectAll().orderBy("h.containerType").execute();
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  const riderId = await readEmployeeId({ db, username: "rider1" });
  await db.deleteFrom("container_movements").execute();

  const round = { db, createdBy: ownerId, containerType: "round" } as const;
  await insertMovementRow({ ...round, type: "purchased", qty: 100, isFull: true, from: "external", to: "station", createdAt: MOMENT });
  await insertMovementRow({ ...round, type: "purchased", qty: 20, isFull: false, from: "external", to: "station", createdAt: MOMENT });
  await insertMovementRow({ ...round, type: "to_rider", qty: 3, isFull: true, from: "station", to: "rider", riderId, createdAt: "2026-03-01T00:00:00.001Z" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a moment leaves out later movements, and no moment counts them all", async () => {
  const before = await readHoldings("2026-02-28T23:59:59.999Z");
  const at = await readHoldings(MOMENT);
  const all = await readHoldings();

  const slim = { containerType: "slim", full: 0, empty: 0 };

  expect(before).toEqual([{ containerType: "round", full: 0, empty: 0 }, slim]);
  expect(at).toEqual([{ containerType: "round", full: 100, empty: 20 }, slim]);
  expect(all).toEqual([{ containerType: "round", full: 97, empty: 20 }, slim]);
});
