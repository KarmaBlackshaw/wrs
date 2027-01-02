import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { payLineSchema, payRunSchema } from "../../src/payroll.ts";
import { payRunRpc } from "../../src/rpc/payRun.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const OVER_INT = 2_147_483_648;
const AT = "2026-06-01T00:00:00.000Z";
const BODY = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };

const RUN = {
  id: ID,
  frequency: "weekly",
  periodStart: "2026-06-01",
  periodEnd: "2026-06-07",
  status: "draft",
  finalizedById: null,
  finalizedByName: null,
  finalizedAt: null,
  grossTotal: 1,
  deductionsTotal: 1,
  netTotal: 1,
  createdAt: AT,
  updatedAt: AT,
};

const LINE = {
  runId: ID,
  employeeId: ID,
  employeeName: "Asa King",
  daysWorked: 1,
  daysWorkedOverride: null,
  delivered: 0,
  base: 1,
  incentive: 0,
  adjustments: [],
  adjustmentsTotal: 0,
  deductions: [],
  deductionsTotal: 0,
  creditHeld: 0,
  creditRecovered: 0,
  creditPayback: 0,
  paidLeaveDays: 0,
  unpaidLeaveDays: 0,
  carriedOver: 0,
  gross: 1,
  net: 1,
};

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("a pay run", () => {
  it.each(["grossTotal", "deductionsTotal", "netTotal"])("takes a %s above the highest stored number, whole numbers only", (field) => {
    expect(toFields(payRunSchema, { ...RUN, [field]: OVER_INT })).toBeUndefined();
    expect(toFields(payRunSchema, { ...RUN, [field]: 1.5 })).toEqual([field]);
  });
});

describe("a pay line", () => {
  it.each(["gross", "deductionsTotal", "creditPayback"])("takes a %s above the highest stored number, whole numbers only", (field) => {
    expect(toFields(payLineSchema, { ...LINE, [field]: OVER_INT })).toBeUndefined();
    expect(toFields(payLineSchema, { ...LINE, [field]: 1.5 })).toEqual([field]);
  });

  it.each(["base", "incentive", "adjustmentsTotal", "creditHeld", "creditRecovered", "carriedOver", "net"])("refuses a %s above its column", (field) => {
    expect(toFields(payLineSchema, { ...LINE, [field]: OVER_INT })).toEqual([field]);
  });

  it("refuses a negative payback", () => {
    expect(toFields(payLineSchema, { ...LINE, creditPayback: -1 })).toEqual(["creditPayback"]);
  });
});

describe("the arguments of create_pay_run", () => {
  const { args } = payRunRpc.create_pay_run;

  it.each([
    { name: "a run", body: BODY, fields: undefined },
    { name: "a start after the end, which the handler refuses", body: { ...BODY, periodStart: "2026-06-08" }, fields: undefined },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "an unknown frequency", body: { ...BODY, frequency: "yearly" }, fields: ["body.frequency"] },
    { name: "a start that is no date", body: { ...BODY, periodStart: "2026-02-29" }, fields: ["body.periodStart"] },
    { name: "an end that is no date", body: { ...BODY, periodEnd: "2026-6-1" }, fields: ["body.periodEnd"] },
    {
      name: "nothing right, reported in the order of the old checks",
      body: { periodEnd: 1, periodStart: 1, frequency: 1 },
      fields: ["body.frequency", "body.periodStart", "body.periodEnd"],
    },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { body })).toEqual(fields);
  });
});

describe.each([
  { fn: "get_pay_run", args: payRunRpc.get_pay_run.args },
  { fn: "recompute_pay_run", args: payRunRpc.recompute_pay_run.args },
  { fn: "finalize_pay_run", args: payRunRpc.finalize_pay_run.args },
])("the arguments of $fn", ({ args }) => {
  it.each([
    { name: "a uuid", raw: { id: ID }, fields: undefined },
    { name: "a null id, which the handler answers with 400", raw: { id: null }, fields: undefined },
    { name: "an id that is not a uuid", raw: { id: "run" }, fields: ["id"] },
    { name: "no id", raw: {}, fields: ["id"] },
    { name: "an extra argument", raw: { id: ID, extra: 1 }, fields: [""] },
  ])("$name", ({ raw, fields }) => {
    expect(toFields(args, raw)).toEqual(fields);
  });
});

it("list_pay_runs takes no argument", () => {
  expect(toFields(payRunRpc.list_pay_runs.args, {})).toBeUndefined();
  expect(toFields(payRunRpc.list_pay_runs.args, { id: ID })).toEqual([""]);
});
