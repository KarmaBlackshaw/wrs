import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { payLineSchema, payRunSchema } from "../../src/payroll.ts";
import { meRpc } from "../../src/rpc/me.ts";
import { payRunRpc } from "../../src/rpc/payRun.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001";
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

const ADJUSTMENT = { employeeId: ID, amount: 1, reason: "Bonus" };

describe("the body of add_pay_adjustment", () => {
  const { args } = payRunRpc.add_pay_adjustment;

  it.each([
    { name: "0", body: { ...ADJUSTMENT, amount: 0 }, fields: undefined },
    { name: "the lowest stored amount", body: { ...ADJUSTMENT, amount: -2_147_483_648 }, fields: undefined },
    { name: "the highest stored amount", body: { ...ADJUSTMENT, amount: 2_147_483_647 }, fields: undefined },
    { name: "an amount below the column", body: { ...ADJUSTMENT, amount: -2_147_483_649 }, fields: ["body.amount"] },
    { name: "an amount above the column", body: { ...ADJUSTMENT, amount: OVER_INT }, fields: ["body.amount"] },
    { name: "a part of a centavo", body: { ...ADJUSTMENT, amount: 1.5 }, fields: ["body.amount"] },
    { name: "an amount as text", body: { ...ADJUSTMENT, amount: "1300" }, fields: ["body.amount"] },
    { name: "a null amount", body: { ...ADJUSTMENT, amount: null }, fields: ["body.amount"] },
    { name: "a null employee", body: { ...ADJUSTMENT, employeeId: null }, fields: ["body.employeeId"] },
    { name: "a null body", body: null, fields: ["body"] },
    { name: "a list", body: [], fields: ["body"] },
    { name: "a text", body: "x", fields: ["body"] },
    {
      name: "nothing right, reported in the order of the old checks",
      body: { reason: "", amount: 1.5, employeeId: "x" },
      fields: ["body.employeeId", "body.amount", "body.reason"],
    },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { id: ID, body })).toEqual(fields);
  });
});

describe("the body of update_pay_line_days", () => {
  const { args } = payRunRpc.update_pay_line_days;

  it.each([
    { name: "0 days", body: { daysWorked: 0 }, fields: undefined },
    { name: "the highest stored number", body: { daysWorked: 2_147_483_647 }, fields: undefined },
    { name: "less than 0", body: { daysWorked: -1 }, fields: ["body.daysWorked"] },
    { name: "a half day", body: { daysWorked: 1.5 }, fields: ["body.daysWorked"] },
    { name: "null days", body: { daysWorked: null }, fields: ["body.daysWorked"] },
    { name: "days as text", body: { daysWorked: "4" }, fields: ["body.daysWorked"] },
    { name: "days above the column", body: { daysWorked: OVER_INT }, fields: ["body.daysWorked"] },
    { name: "a null body", body: null, fields: ["body.daysWorked"] },
    { name: "a list", body: [], fields: ["body.daysWorked"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(args, { id: ID, employee_id: ID, body })).toEqual(fields);
  });
});

describe.each([
  { fn: "exclude_pay_run_shortage", args: payRunRpc.exclude_pay_run_shortage.args },
  { fn: "dismiss_pay_run_shortage", args: payRunRpc.dismiss_pay_run_shortage.args },
])("a body of $fn that is not an object", ({ args }) => {
  it.each([
    { name: "null", body: null },
    { name: "a list", body: [] },
    { name: "a text", body: "x" },
  ])("names the reason, for $name", ({ body }) => {
    expect(toFields(args, { id: ID, shortage_id: ID, body })).toEqual(["body.reason"]);
  });
});

describe.each([
  { fn: "add_pay_adjustment", args: payRunRpc.add_pay_adjustment.args, raw: { id: ID }, body: { employeeId: ID, amount: 1 } },
  { fn: "exclude_pay_run_shortage", args: payRunRpc.exclude_pay_run_shortage.args, raw: { id: ID, shortage_id: ID }, body: {} },
  { fn: "dismiss_pay_run_shortage", args: payRunRpc.dismiss_pay_run_shortage.args, raw: { id: ID, shortage_id: ID }, body: {} },
])("the reason of $fn", ({ args, raw, body }) => {
  const parse = (reason: unknown) => args.safeParse({ ...raw, body: { ...body, reason } });

  it("is required", () => {
    expect(toFields(args, { ...raw, body })).toEqual(["body.reason"]);
  });

  it("is trimmed", () => {
    expect(parse(" a ").data?.body.reason).toBe("a");
  });

  it.each([
    { name: "255 emoji", reason: "😀".repeat(255), isAccepted: true },
    { name: "256 emoji", reason: "😀".repeat(256), isAccepted: false },
    { name: "255 letters between spaces", reason: ` ${"a".repeat(255)} `, isAccepted: true },
    { name: "256 letters", reason: "a".repeat(256), isAccepted: false },
    { name: "spaces only", reason: "   ", isAccepted: false },
    { name: "a number", reason: 1, isAccepted: false },
  ])("of $name", ({ reason, isAccepted }) => {
    expect(parse(reason).success).toBe(isAccepted);
  });
});

describe.each([
  { fn: "add_pay_adjustment", args: payRunRpc.add_pay_adjustment.args, ids: ["id"], body: ADJUSTMENT, noBody: ["body"] },
  { fn: "update_pay_line_days", args: payRunRpc.update_pay_line_days.args, ids: ["id", "employee_id"], body: { daysWorked: 1 }, noBody: ["body.daysWorked"] },
  { fn: "exclude_pay_run_shortage", args: payRunRpc.exclude_pay_run_shortage.args, ids: ["id", "shortage_id"], body: { reason: "x" }, noBody: ["body.reason"] },
  { fn: "dismiss_pay_run_shortage", args: payRunRpc.dismiss_pay_run_shortage.args, ids: ["id", "shortage_id"], body: { reason: "x" }, noBody: ["body.reason"] },
  { fn: "get_my_payslip", args: payRunRpc.get_my_payslip.args, ids: ["run_id"], body: undefined },
])("the ids of $fn", ({ args, ids, body, noBody }) => {
  const toRaw = (value: string | null) => ({ ...Object.fromEntries(ids.map((name) => [name, value])), ...(body && { body }) });

  it("may be null, which the handler answers with 400", () => {
    expect(toFields(args, toRaw(null))).toBeUndefined();
  });

  it("must each be a uuid", () => {
    expect(toFields(args, toRaw("run"))).toEqual(ids);
  });

  it("may be in capitals", () => {
    expect(toFields(args, toRaw(ID.toUpperCase()))).toBeUndefined();
  });

  it.each(Object.keys(toRaw(ID)))("need %s", (name) => {
    const rest = Object.fromEntries(Object.entries(toRaw(ID)).filter(([key]) => key !== name));

    expect(toFields(args, rest)).toEqual(name === "body" ? noBody : [name]);
  });

  it("come with no other argument", () => {
    expect(toFields(args, { ...toRaw(ID), extra: 1 })).toEqual([""]);
  });
});

it("get_me_summary takes no argument", () => {
  expect(toFields(meRpc.get_me_summary.args, {})).toBeUndefined();
  expect(toFields(meRpc.get_me_summary.args, { id: ID })).toEqual([""]);
});
