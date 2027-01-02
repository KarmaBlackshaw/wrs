import type { TLocationKind, TMovementType } from "@wrs/contract/container";
import { dailyClosingReportSchema } from "@wrs/contract/dailyReport";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { toClosingContainer } from "../../support/toClosingContainer.ts";
import { toClosingStation } from "../../support/toClosingStation.ts";

const DATE = "2026-03-10";
const DAY_BEFORE = "2026-03-09T02:00:00.000Z";
const AT = "2026-03-10T02:00:00.000Z";

type TMove = { type: TMovementType; containerType: string; qty: number; isFull: boolean; from: TLocationKind; to: TLocationKind; createdAt?: string };

let desk: Awaited<ReturnType<typeof openReportDesk>>;

const move = (movement: TMove) =>
  insertMovementRow({ db: desk.db, createdBy: desk.ids.owner, riderId: desk.ids.rico, customerId: desk.ids.customer, createdAt: AT, ...movement });

beforeAll(async () => {
  desk = await openReportDesk();

  await desk.db
    .insertInto("container_types")
    .values([
      { code: "Zed", deliverable: false, deposit_amount: 1 },
      { code: "barrel", deliverable: true, deposit_amount: 1 },
    ])
    .execute();
});

beforeEach(async () => {
  await clearReportRows(desk.db);
});

afterAll(async () => {
  await desk.db.destroy();
});

test("each type has what the station held before the day, what went out and in, and what it held at the end", async () => {
  await move({ type: "purchased", containerType: "Zed", qty: 1000, isFull: true, from: "external", to: "station", createdAt: DAY_BEFORE });
  await move({ type: "purchased", containerType: "Zed", qty: 2000, isFull: false, from: "external", to: "station", createdAt: DAY_BEFORE });
  await move({ type: "to_rider", containerType: "Zed", qty: 50, isFull: true, from: "station", to: "rider", createdAt: DAY_BEFORE });

  await move({ type: "purchased", containerType: "Zed", qty: 1, isFull: true, from: "external", to: "station" });
  await move({ type: "returned", containerType: "Zed", qty: 2, isFull: false, from: "rider", to: "station" });
  await move({ type: "returned", containerType: "Zed", qty: 4, isFull: true, from: "customer", to: "station" });
  await move({ type: "to_rider", containerType: "Zed", qty: 8, isFull: true, from: "station", to: "rider" });
  await move({ type: "to_customer", containerType: "Zed", qty: 16, isFull: true, from: "station", to: "customer" });
  await move({ type: "damaged", containerType: "Zed", qty: 32, isFull: false, from: "station", to: "external" });
  await move({ type: "to_customer", containerType: "Zed", qty: 64, isFull: true, from: "rider", to: "customer" });
  await move({ type: "collected", containerType: "Zed", qty: 128, isFull: false, from: "customer", to: "rider" });
  await move({ type: "filled", containerType: "Zed", qty: 256, isFull: true, from: "station", to: "station" });

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual({
    date: DATE,
    sessions: [],
    station: toClosingStation(),
    containers: [
      toClosingContainer("barrel"),
      toClosingContainer("round"),
      toClosingContainer("slim"),
      { containerType: "Zed", openingFull: 950, openingEmpty: 2000, out: 56, in: 7, closingFull: 1187, closingEmpty: 1714 },
    ],
  });
});

test("the station can hold less than nothing, and a type with only one direction has zero for the other", async () => {
  await move({ type: "to_rider", containerType: "slim", qty: 1, isFull: true, from: "station", to: "rider", createdAt: DAY_BEFORE });
  await move({ type: "damaged", containerType: "slim", qty: 20, isFull: false, from: "station", to: "external", createdAt: DAY_BEFORE });
  await move({ type: "to_rider", containerType: "slim", qty: 300, isFull: true, from: "station", to: "rider" });
  await move({ type: "damaged", containerType: "slim", qty: 4000, isFull: false, from: "station", to: "external" });
  await move({ type: "returned", containerType: "round", qty: 5, isFull: false, from: "rider", to: "station" });

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual({
    date: DATE,
    sessions: [],
    station: toClosingStation(),
    containers: [
      toClosingContainer("barrel"),
      toClosingContainer("round", { in: 5, closingEmpty: 5 }),
      toClosingContainer("slim", { openingFull: -1, openingEmpty: -20, out: 4300, closingFull: -301, closingEmpty: -4020 }),
      toClosingContainer("Zed"),
    ],
  });

  expect(dailyClosingReportSchema.parse(report)).toEqual(report);
});
