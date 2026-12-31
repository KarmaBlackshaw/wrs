import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { z } from "zod";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";
import { runSqlFile } from "../../../db/runSqlFile.ts";
import { openDb } from "../../db/support/openDb.ts";
import type { TFunctionCases, TParityHandler, TWrittenCase } from "../types.ts";
import { checkToy } from "./support/checkToy.ts";
import { openToy, type TToy } from "./support/openToy.ts";
import { toyCases } from "./support/toyCases.ts";
import { toCreditHandler, toyCreditCases } from "./support/toyCredit.ts";
import { ANOTHER_EMPLOYEE, toPayslipHandler, toyPayslipCases } from "./support/toyPayslip.ts";
import { CHARGE_FAULTS, createToyTarget, type TChargeSteps } from "./toyHandlers.ts";

const TOY_FILES = ["toyCredit.sql", "toyPayslip.sql"].map((file) => fileURLToPath(new URL(`./support/${file}`, import.meta.url)));

const chargeCases: TFunctionCases = {
  ...toyCases.toy_charge,
  cases: toyCases.toy_charge.cases.filter(({ name }) => name !== "permission taken away"),
};

const chargeArgs = z.object({ body: z.looseObject({ amount: z.number() }) });

let toy: TToy;

beforeAll(async () => {
  toy = await openToy();
  const db = openDb(toDatabaseUrl({ url: inject("oracleUrl"), database: toy.templates.oracle }));

  try {
    for (const file of TOY_FILES) {
      await runSqlFile(db, file);
    }
  } finally {
    await db.destroy();
  }
});

afterAll(() => toy.close());

const toChargeHandler = (charge: Partial<TChargeSteps> = {}) => createToyTarget({ ...toy, charge }).get("toy_charge");

type TChargeOptions = { handler?: TParityHandler; args?: z.ZodType; result?: z.ZodType };

const checkCharge = async ({ handler = toChargeHandler(), args = chargeCases.args, result = chargeCases.result }: TChargeOptions = {}) => {
  const { checked } = await checkToy({ toy, fn: "toy_charge", functionCases: { ...chargeCases, args, result }, handler });

  return checked;
};

const checkCredit = async ({ isReadFirst }: { isReadFirst: boolean }) => {
  const checked = await checkToy({ toy, fn: "toy_credit", functionCases: toyCreditCases, handler: toCreditHandler({ isReadFirst }) });

  return checked;
};

const checkPayslip = async ({ permission, written = [] }: { permission: string; written?: readonly TWrittenCase[] }) => {
  const functionCases = { ...toyPayslipCases, cases: [...toyPayslipCases.cases, ...written] };
  const { checked } = await checkToy({ toy, fn: "toy_payslip", functionCases, handler: toPayslipHandler(permission) });

  return checked;
};

test("a correct handler is ported without a written case for its permission", async () => {
  const checked = await checkCharge();

  expect(checked).toMatchObject({ status: "ported", reasons: [], notes: [] });
  expect(checked?.counts).toMatchObject({ written: { passed: 5 }, access: { passed: 15 }, clock: { passed: 2 } });
});

const CHARGE_ORIGINS = ["", ", from written: fee just under a half", ", from written: no fee"];

describe("a check of the wrong permission is failed by the access cases alone", () => {
  test.for([
    { wrong: "a weaker one", charge: CHARGE_FAULTS.wrongPermission, failed: ["access: all but expenses.manage"] },
    { wrong: "an unrelated one", charge: { permission: "receipts.view" }, failed: ["access: all but expenses.manage", "access: only expenses.manage"] },
  ])("$wrong", async ({ charge, failed }, { expect }) => {
    const checked = await checkCharge({ handler: toChargeHandler(charge) });

    expect(checked?.status).toBe("failed");
    expect(checked?.failures.map(({ parityCase }) => parityCase.name)).toEqual(CHARGE_ORIGINS.flatMap((origin) => failed.map((name) => `${name}${origin}`)));
  });
});

test("a handler that rounds a fraction the old function refuses fails", async () => {
  const handler = toChargeHandler();

  const rounding: TParityHandler = {
    kind: "write",
    run: async (call) => {
      const { data } = chargeArgs.safeParse(call.args);
      const args = data ? z.record(z.string(), z.json()).parse({ body: { ...data.body, amount: Math.round(data.body.amount) } }) : call.args;
      const result = await handler?.run({ ...call, args });

      return result;
    },
  };

  const checked = await checkCharge({ handler: rounding });

  expect(checked?.status).toBe("failed");
  expect(checked?.failures.map(({ parityCase }) => parityCase.name)).toEqual(["generated: body.amount not whole"]);
});

test.for([
  { schema: "an empty one", args: z.object({}) },
  { schema: "one that takes anything", args: z.any() },
])("a correct handler is not ported with $schema for its arguments", async ({ args }, { expect }) => {
  const checked = await checkCharge({ args });

  expect(checked?.status).toBe("not ported");
  expect(checked?.reasons).toEqual(expect.arrayContaining(["args does not declare body", "no case came out of args"]));
});

describe("a correct handler whose result schema is narrower than the old results", () => {
  const WRITTEN_BALANCE = 1543;
  const toResult = (highest: number) => z.looseObject({ balance: z.int().max(highest) });

  test("is ported with a note when only cases the tool made go beyond it", async () => {
    const checked = await checkCharge({ result: toResult(WRITTEN_BALANCE) });

    expect(checked).toMatchObject({ status: "ported", reasons: [] });

    expect(checked?.notes).toEqual(
      ["at maximum", "many decimals"].map(
        (change) => `generated: body.ratePercent ${change}: result schema: the old result does not fit either: balance: Too big: expected number to be <=1543`
      )
    );
  });

  test("fails when a written case goes beyond it", async () => {
    const checked = await checkCharge({ result: toResult(WRITTEN_BALANCE - 1) });

    expect(checked?.status).toBe("failed");
    expect(checked?.failures.map(({ parityCase }) => parityCase.name)).toEqual(["written: charge"]);
    expect(checked?.failures[0]?.differences).toMatchObject([{ oracle: "a result that does not fit either: correct the schema in the contract" }]);
  });
});

describe("a written race of a function that takes no lock", () => {
  test("fails a handler that reads the balance and writes it later", async () => {
    const { evidence, checked } = await checkCredit({ isReadFirst: true });

    expect(evidence?.isLocking).toBe(false);
    expect(evidence?.races.map(({ name }) => name)).toEqual(["two credits"]);
    expect(checked?.failures).toEqual([]);
    expect(checked?.status).toBe("not ported");
    expect(checked?.reasons).toEqual([expect.stringMatching(/^race two credits differs: .* credit_limit: oracle 550, node 530$/)]);
  });

  test("passes a handler that adds in one statement", async () => {
    const { checked } = await checkCredit({ isReadFirst: false });

    expect(checked).toMatchObject({ status: "ported", reasons: [] });
  });
});

describe("a permission the base case does not reach", () => {
  test("is noted, because a check of the wrong one passes", async () => {
    const checked = await checkPayslip({ permission: "receipts.view" });

    expect(checked).toMatchObject({ status: "ported", notes: ["no case shows what these permissions decide: payroll.view"] });
  });

  test("is shown by a written case that reaches it", async () => {
    const checked = await checkPayslip({ permission: "payroll.view", written: [ANOTHER_EMPLOYEE] });

    expect(checked).toMatchObject({ status: "ported", reasons: [], notes: [] });
  });

  test("fails a check of the wrong one once a written case reaches it", async () => {
    const checked = await checkPayslip({ permission: "receipts.view", written: [ANOTHER_EMPLOYEE] });

    expect(checked?.status).toBe("failed");
    expect(checked?.failures.map(({ parityCase }) => parityCase.name)).toEqual(["access: all but payroll.view, from written: another employee"]);
  });
});
