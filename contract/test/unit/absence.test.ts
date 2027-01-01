import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { absenceRpc } from "../../src/rpc/absence.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const PERIOD = { employeeId: ID, from: "2026-06-15", to: "2026-06-17" };
const ENTRY = { customerId: ID, coveringRiderId: ID };
const ABSENCE = { ...PERIOD, coverage: [ENTRY] };

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe.each([
  { fn: "create_absence", args: absenceRpc.create_absence.args, valid: ABSENCE },
  { fn: "preview_absence", args: absenceRpc.preview_absence.args, valid: PERIOD },
])("the arguments of $fn", ({ args, valid }) => {
  it.each([
    { name: "a valid body", changes: {}, fields: undefined },
    { name: "an employee id that is not a uuid", changes: { employeeId: "rider" }, fields: ["body.employeeId"] },
    { name: "a null employee id", changes: { employeeId: null }, fields: ["body.employeeId"] },
    { name: "no employee id", changes: { employeeId: undefined }, fields: ["body.employeeId"] },
    { name: "a first day that is not a date", changes: { from: "2026-02-30" }, fields: ["body.from"] },
    { name: "a first day in the year 0000", changes: { from: "0000-01-01" }, fields: ["body.from"] },
    { name: "no first day", changes: { from: undefined }, fields: ["body.from"] },
    { name: "a last day that is not a date", changes: { to: "2026-02-30" }, fields: ["body.to"] },
    { name: "a last day in the year 0000", changes: { to: "0000-01-01" }, fields: ["body.to"] },
    { name: "no last day", changes: { to: undefined }, fields: ["body.to"] },
  ])("$name", ({ changes, fields }) => {
    expect(toFields(args, { body: { ...valid, ...changes } })).toEqual(fields);
  });

  it("refuses a null body", () => {
    expect(toFields(args, { body: null })).toEqual(["body"]);
  });

  it("refuses an extra argument", () => {
    expect(toFields(args, { body: valid, extra: 1 })).toEqual([""]);
  });

  it("drops an extra key in the body", () => {
    expect(args.parse({ body: { ...valid, extra: 1 } })).toEqual({ body: valid });
  });
});

describe("create_absence coverage", () => {
  const { args } = absenceRpc.create_absence;

  it.each([
    { name: "an empty list", coverage: [], fields: undefined },
    { name: "no list", coverage: undefined, fields: ["body.coverage"] },
    { name: "null", coverage: null, fields: ["body.coverage"] },
    { name: "an object", coverage: {}, fields: ["body.coverage"] },
    { name: "a null entry", coverage: [null], fields: ["body.coverage.0"] },
    { name: "a customer id that is not a uuid", coverage: [{ ...ENTRY, customerId: "customer" }], fields: ["body.coverage.0.customerId"] },
    { name: "a rider id that is not a uuid", coverage: [{ ...ENTRY, coveringRiderId: "rider" }], fields: ["body.coverage.0.coveringRiderId"] },
    { name: "no rider id", coverage: [{ customerId: ID }], fields: ["body.coverage.0.coveringRiderId"] },
  ])("$name", ({ coverage, fields }) => {
    expect(toFields(args, { body: { ...PERIOD, coverage } })).toEqual(fields);
  });

  it("drops an extra key in an entry", () => {
    expect(args.parse({ body: { ...PERIOD, coverage: [{ ...ENTRY, extra: 1 }] } })).toEqual({ body: ABSENCE });
  });
});

describe("preview_absence body", () => {
  it("drops a coverage key", () => {
    expect(absenceRpc.preview_absence.args.parse({ body: ABSENCE })).toEqual({ body: PERIOD });
  });
});
