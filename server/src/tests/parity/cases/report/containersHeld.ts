import type { TWrittenCase } from "../../types.ts";
import { RIDER_ID, SECOND_RIDER_ID } from "../support/employeeIds.ts";
import { toContainerTypeStatement } from "../support/toContainerTypeStatement.ts";
import { toCustomerStatement } from "../support/toCustomerStatement.ts";
import { toMovementStatement } from "../support/toMovementStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const SLUG = "containers-held";
const DATE = "2026-06-11";
const AT = "2026-06-01T00:00:00Z";

type TMovement = Omit<Parameters<typeof toMovementStatement>[0], "n" | "at"> & { at?: string };

const toCustomerMovement = (customer: number, containerType: string, qty: number, at = AT): TMovement => ({
  type: "to_customer",
  containerType,
  qty,
  isFull: true,
  from: "station",
  to: "customer",
  customer,
  at,
});

const MOVEMENTS: readonly TMovement[] = [
  { type: "purchased", containerType: "round", qty: 100, isFull: false, from: "external", to: "station" },
  { type: "filled", containerType: "round", qty: 40, isFull: true, from: "station", to: "station" },
  { type: "to_rider", containerType: "round", qty: 9, isFull: true, from: "station", to: "rider", riderId: RIDER_ID },
  toCustomerMovement(3, "jug", 6),
  toCustomerMovement(3, "round", 8),
  { type: "collected", containerType: "round", qty: 4, isFull: false, from: "customer", to: "rider", riderId: RIDER_ID, customer: 1 },
  toCustomerMovement(1, "round", 11),
  { type: "purchased", containerType: "slim", qty: 30, isFull: false, from: "external", to: "station" },
  toCustomerMovement(1, "jug", 3),
  { type: "to_rider", containerType: "slim", qty: 5, isFull: true, from: "station", to: "rider", riderId: SECOND_RIDER_ID },
  { type: "returned", containerType: "slim", qty: 5, isFull: true, from: "rider", to: "station", riderId: SECOND_RIDER_ID },
  toCustomerMovement(2, "round", 2, "2026-06-11T15:59:59.999Z"),
  toCustomerMovement(2, "round", 50, "2026-06-11T16:00:00.000Z"),
];

const SETUP = [
  toContainerTypeStatement("jug"),
  toCustomerStatement({ n: 1, firstName: "ana", lastName: "Lim" }),
  toCustomerStatement({ n: 2, firstName: "Bo", lastName: "Tan" }),
  toCustomerStatement({ n: 3, firstName: "ana", lastName: "Lim" }),
  ...MOVEMENTS.map(({ at = AT, ...movement }, index) => toMovementStatement({ n: index + 1, at, ...movement })),
];

export const containersHeldCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: DATE, to: DATE }, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2025-12-01", to: "2025-12-01" }, setup: SETUP }),
  toReportCase({
    name: "a movement later today than now",
    slug: SLUG,
    now: "2026-06-11T01:00:00.000Z",
    setup: [
      toMovementStatement({
        n: 1,
        at: "2026-06-11T10:00:00.000Z",
        type: "purchased",
        containerType: "round",
        qty: 7,
        isFull: true,
        from: "external",
        to: "station",
      }),
    ],
  }),
];
