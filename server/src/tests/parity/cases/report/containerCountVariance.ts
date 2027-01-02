import type { TWrittenCase } from "../../types.ts";
import { toContainerCountStatement } from "../support/toContainerCountStatement.ts";
import { toContainerTypeStatement } from "../support/toContainerTypeStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const SLUG = "container-count-variance";

const COUNTS: readonly [date: string, type: string, full: number, empty: number, expectedFull: number, expectedEmpty: number][] = [
  ["2026-06-10", "round", 50, 60, 48, 65],
  ["2026-06-10", "jug", 11, 12, 21, 32],
  ["2026-06-11", "slim", 100, 200, 97, 204],
  ["2026-06-10", "slim", 70, 80, 69, 88],
  ["2026-06-09", "round", 1, 1, 1, 1],
  ["2026-06-12", "round", 2, 2, 2, 2],
];

const SETUP = [
  toContainerTypeStatement("jug"),
  ...COUNTS.map(([date, type, full, empty, expectedFull, expectedEmpty], index) =>
    toContainerCountStatement({ n: index + 1, date, type, full, empty, expectedFull, expectedEmpty })
  ),
];

export const containerCountVarianceCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: "2026-06-10", to: "2026-06-11" }, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2026-06-01", to: "2026-06-02" }, setup: SETUP }),
];
