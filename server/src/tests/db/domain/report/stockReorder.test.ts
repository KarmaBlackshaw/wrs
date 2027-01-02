import { afterAll, beforeAll, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertStockEntry } from "../../support/insertStockEntry.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const COLUMNS = toExpectedColumns([
  ["item", "Item", "text"],
  ["onHand", "On hand", "number"],
  ["reorderLevel", "Reorder level", "number"],
  ["status", "Status", "text"],
]);

const ENTRY_AT = "2026-01-10T00:00:00Z";

let reports: TReports;

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;

  const stock = (slot: number, qty: number, createdAt = ENTRY_AT) =>
    insertStockEntry({ db, consumableId: toReportId(slot), qty, createdAt, createdBy: ids.owner });

  await insertConsumable({ db, id: toReportId(1102), name: "Labels", unit: "roll", reorderLevel: 20, createdAt: "2026-01-02T00:00:00Z" });
  await insertConsumable({ db, id: toReportId(1101), name: "Caps", unit: "pc", reorderLevel: 10, createdAt: "2026-01-02T00:00:00Z" });
  await insertConsumable({ db, id: toReportId(1103), name: "Soap", unit: "L", reorderLevel: 30, createdAt: "2026-01-03T00:00:00Z" });

  await insertConsumable({
    db,
    id: toReportId(1104),
    name: "Filter",
    kind: "maintenance",
    intervalDays: 30,
    reorderLevel: 40,
    createdAt: "2026-01-04T00:00:00Z",
  });

  await insertConsumable({ db, id: toReportId(1105), name: "Seal", reorderLevel: 0, createdAt: REPORT_EDGES.last });
  await insertConsumable({ db, id: toReportId(1100), name: "Neg", reorderLevel: 2.5, createdAt: "2026-01-01T00:00:00Z" });
  await insertConsumable({ db, id: toReportId(1106), name: "Late", reorderLevel: 1, createdAt: REPORT_EDGES.after });

  await stock(1101, 12.5);
  await stock(1101, -2.5, REPORT_EDGES.last);
  await stock(1101, 1000, REPORT_EDGES.after);
  await stock(1102, 20.001);
  await stock(1103, 45);
  await stock(1104, 60.001);
  await stock(1100, -3);
});

afterAll(async () => {
  await reports.db.destroy();
});

test("every consumable made by the end of the last day with what it had on hand then, oldest first", async () => {
  const report = await reports.read({ slug: "stock-reorder", query: { from: REPORT_EDGES.from, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { item: "Neg (pc)", onHand: -3, reorderLevel: 2.5, status: "Reorder now" },
      { item: "Caps (pc)", onHand: 10, reorderLevel: 10, status: "Reorder now" },
      { item: "Labels (roll)", onHand: 20.001, reorderLevel: 20, status: "Reorder soon" },
      { item: "Soap (L)", onHand: 45, reorderLevel: 30, status: "Reorder soon" },
      { item: "Filter (pc)", onHand: 60.001, reorderLevel: 40, status: "OK" },
      { item: "Seal (pc)", onHand: 0, reorderLevel: 0, status: "Reorder now" },
    ],
  });
});

test("a range that ends after now counts up to its end", async () => {
  const query = { from: REPORT_EDGES.from, to: REPORT_EDGES.to };
  const report = await reports.read({ slug: "stock-reorder", query });
  const earlyReport = await reports.read({ slug: "stock-reorder", query, now: REPORT_EDGES.noon });

  expect(earlyReport).toEqual(report);
});
