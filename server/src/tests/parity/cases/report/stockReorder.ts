import type { TWrittenCase } from "../../types.ts";
import { toConsumableStatement } from "../support/toConsumableStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toStockEntryStatement } from "../support/toStockEntryStatement.ts";

const SLUG = "stock-reorder";
const LAST = "2026-06-11T15:59:59.999Z";
const AFTER = "2026-06-11T16:00:00.000Z";
const ENTRY_AT = "2026-01-10T00:00:00Z";

const ENTRIES: readonly [consumable: number, qty: number, createdAt: string][] = [
  [1, 12.5, ENTRY_AT],
  [1, -2.5, LAST],
  [1, 1000, AFTER],
  [2, 20.001, ENTRY_AT],
  [3, 45, ENTRY_AT],
  [4, 60.001, ENTRY_AT],
  [6, -3, ENTRY_AT],
];

const SETUP = [
  toConsumableStatement({ n: 2, name: "Labels", unit: "roll", reorderLevel: 20, createdAt: "2026-01-02T00:00:00Z" }),
  toConsumableStatement({ n: 1, name: "Caps", reorderLevel: 10, createdAt: "2026-01-02T00:00:00Z" }),
  toConsumableStatement({ n: 3, name: "Soap", unit: "L", reorderLevel: 30, createdAt: "2026-01-03T00:00:00Z" }),
  toConsumableStatement({ n: 4, name: "Filter", kind: "maintenance", intervalDays: 30, reorderLevel: 40, createdAt: "2026-01-04T00:00:00Z" }),
  toConsumableStatement({ n: 5, name: "Seal", createdAt: LAST }),
  toConsumableStatement({ n: 6, name: "Neg", reorderLevel: 2.5, createdAt: "2026-01-01T00:00:00Z" }),
  toConsumableStatement({ n: 7, name: "Late", reorderLevel: 1, createdAt: AFTER }),
  ...ENTRIES.map(([consumable, qty, createdAt], index) => toStockEntryStatement({ n: index + 1, consumable, qty, createdAt })),
];

export const stockReorderCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: "2026-06-10", to: "2026-06-11" }, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2025-12-01", to: "2025-12-01" }, setup: SETUP }),
];
