import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import type { TWrittenCase } from "../../types.ts";
import { RIDER_ID, SECOND_RIDER_ID } from "../support/employeeIds.ts";
import { toPayRunStatement } from "../support/toPayRunStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toShortageId } from "../support/toShortageId.ts";
import { toShortageStatement } from "../support/toShortageStatement.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

const ROWS = [
  toPayRunStatement({ n: 1, start: "2026-06-01", end: "2026-06-07", status: "finalized" }),
  toShortageStatement({ n: 1, employeeId: RIDER_ID, source: "trip", cash: 101, containers: 1, createdAt: first }),
  toShortageStatement({ n: 2, employeeId: SECOND_RIDER_ID, source: "drawer", cash: 202, containers: 2, createdAt: last, excludedRun: 1 }),
  toShortageStatement({
    n: 3,
    employeeId: RIDER_ID,
    source: "trip",
    cash: 303,
    containers: 3,
    createdAt: noon,
    deductedRun: 1,
    isDismissed: true,
  }),
  toShortageStatement({
    n: 4,
    employeeId: SECOND_RIDER_ID,
    source: "drawer",
    cash: 404,
    containers: 4,
    createdAt: noon,
    excludedRun: 1,
    isDismissed: true,
  }),
  toShortageStatement({ n: 5, cash: 5, createdAt: before }),
  toShortageStatement({ n: 6, cash: 6, createdAt: after }),
];

const SLUG = "shortages";

export const shortagesCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from, to }, setup: [] }),
  toReportCase({
    name: "a source without a label",
    slug: SLUG,
    query: { from, to },
    setup: [...ROWS, `update public.shortages set source = 'owner' where id = '${toShortageId(1)}'`],
  }),
];
