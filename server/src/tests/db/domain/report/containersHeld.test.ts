import type { TLocationKind, TMovementType } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportData } from "../../support/clearReportData.ts";
import { insertContainerType } from "../../support/insertContainerType.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const COLUMNS = toExpectedColumns([
  ["location", "Location", "text"],
  ["type", "Type", "text"],
  ["full", "Full", "number"],
  ["empty", "Empty", "number"],
  ["total", "Total", "number"],
]);

const AT = "2026-06-01T00:00:00Z";
const C1 = toReportId(1101);
const C2 = toReportId(1102);
const C3 = toReportId(1103);

type TMove = {
  type: TMovementType;
  containerType: string;
  qty: number;
  isFull: boolean;
  from: TLocationKind;
  to: TLocationKind;
  riderId?: string;
  customerId?: string;
  createdAt?: string;
};

let reports: TReports;

const move = (movement: TMove) => insertMovementRow({ db: reports.db, createdBy: reports.ids.owner, createdAt: AT, ...movement });

const toCustomer = (customerId: string, containerType: string, qty: number, createdAt = AT) =>
  move({ type: "to_customer", containerType, qty, isFull: true, from: "station", to: "customer", customerId, createdAt });

beforeAll(async () => {
  reports = await openReports();
  const { db } = reports;

  await insertContainerType({ db, code: "jug" });
  await insertCustomer({ db, id: C1, firstName: "ana", lastName: "Lim" });
  await insertCustomer({ db, id: C2, firstName: "Zed", lastName: "Tan" });
  await insertCustomer({ db, id: C3, firstName: "ana", lastName: "Lim" });
});

beforeEach(async () => {
  await clearReportData(reports.db);
});

afterAll(async () => {
  await reports.db.destroy();
});

test("what the station, each rider and each customer hold at the end of the last day", async () => {
  const { ids, read } = reports;

  await move({ type: "purchased", containerType: "round", qty: 100, isFull: false, from: "external", to: "station" });
  await move({ type: "filled", containerType: "round", qty: 40, isFull: true, from: "station", to: "station" });
  await move({ type: "to_rider", containerType: "round", qty: 9, isFull: true, from: "station", to: "rider", riderId: ids.rico });
  await toCustomer(C3, "jug", 6);
  await toCustomer(C3, "round", 8);
  await move({ type: "collected", containerType: "round", qty: 4, isFull: false, from: "customer", to: "rider", riderId: ids.rico, customerId: C1 });
  await toCustomer(C1, "round", 11);
  await move({ type: "purchased", containerType: "slim", qty: 30, isFull: false, from: "external", to: "station" });
  await toCustomer(C1, "jug", 3);
  await move({ type: "to_rider", containerType: "slim", qty: 5, isFull: true, from: "station", to: "rider", riderId: ids.ben });
  await move({ type: "returned", containerType: "slim", qty: 5, isFull: true, from: "rider", to: "station", riderId: ids.ben });
  await toCustomer(C2, "round", 2, REPORT_EDGES.last);
  await toCustomer(C2, "round", 50, REPORT_EDGES.after);

  const report = await read({ slug: "containers-held", query: { from: REPORT_EDGES.to, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { location: "ana Lim", type: "jug", full: null, empty: null, total: 3 },
      { location: "ana Lim", type: "jug", full: null, empty: null, total: 6 },
      { location: "ana Lim", type: "Round", full: null, empty: null, total: 7 },
      { location: "ana Lim", type: "Round", full: null, empty: null, total: 8 },
      { location: "Zed Tan", type: "Round", full: null, empty: null, total: 2 },
      { location: "Rico Santos", type: "Round", full: 9, empty: 4, total: 13 },
      { location: "Station", type: "jug", full: -9, empty: 0, total: -9 },
      { location: "Station", type: "Round", full: 10, empty: 60, total: 70 },
      { location: "Station", type: "Slim", full: 0, empty: 30, total: 30 },
    ],
  });
});

test("a movement later today than now is counted when the range ends today", async () => {
  await move({ type: "purchased", containerType: "round", qty: 7, isFull: true, from: "external", to: "station", createdAt: "2026-06-11T10:00:00.000Z" });

  const report = await reports.read({ slug: "containers-held", now: "2026-06-11T01:00:00.000Z" });

  expect(report).toEqual({ columns: COLUMNS, rows: [{ location: "Station", type: "Round", full: 7, empty: 0, total: 7 }] });
});
