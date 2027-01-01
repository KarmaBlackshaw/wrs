import type { TLoanRequest } from "@wrs/contract/loan";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { requestLoan } from "../../../../domain/loan/requestLoan.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const LATER = "2026-06-15T04:00:00.001Z";
const LOAN_KEYS = ["loan.maxAmount", "loan.maxTermMonths", "loan.interestRatePct", "loan.interestMethod"];

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let employees = 0;

const addEmployee = async () => {
  employees += 1;
  const id = `7a1e0c52-0b0d-4c1e-9d3a-5f00000263${employees.toString().padStart(2, "0")}`;
  await insertEmployee({ db: seeded.db, id, roleId: BUILTIN_ROLE_IDS.washer });

  return id;
};

const request = (actorId: string, body: TLoanRequest, now = NOW) =>
  runHandler({ db: seeded.db, actorId, now: new Date(now), run: (ctx) => requestLoan(ctx, { body }) });

const advance = (principal: number): TLoanRequest => ({ type: "advance", principal });

const toOverMax = (field: "principal" | "termMonths", max: number) => ({ statusCode: 422, body: { code: "loan.over_max", details: { field, max } } });

const toNotSet = (key: string) => ({ statusCode: 422, body: { code: "setting.not_set", details: { key } } });

const removeSettings = async (...keys: string[]) => {
  await seeded.db.deleteFrom("settings").where("key", "in", keys).execute();
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  const { db } = seeded;
  await removeSettings(...LOAN_KEYS);
  await insertSetting({ db, key: "loan.maxAmount", value: 100_000 });
  await insertSetting({ db, key: "loan.maxTermMonths", value: 6 });
  await insertSetting({ db, key: "loan.interestRatePct", value: 2 });
  await insertSetting({ db, key: "loan.interestMethod", value: "flat" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the maximum itself is allowed and one centavo more is refused, for a loan and an advance", async () => {
  const id = await addEmployee();

  await expect(request(id, advance(100_000))).resolves.toMatchObject({ principal: 100_000 });
  await expect(request(id, advance(100_001))).rejects.toMatchObject(toOverMax("principal", 100_000));
  await expect(request(id, { type: "loan", principal: 100_001, termMonths: 99 })).rejects.toMatchObject(toOverMax("principal", 100_000));
});

test.each([50_000, 200_000])("an override of %i in the pay plan wins over the setting", async (maxLoanAmountOverride) => {
  const id = await addEmployee();
  await insertPayPlan({ db: seeded.db, employeeId: id, maxLoanAmountOverride });

  await expect(request(id, advance(maxLoanAmountOverride))).resolves.toMatchObject({ principal: maxLoanAmountOverride });
  await expect(request(id, advance(maxLoanAmountOverride + 1))).rejects.toMatchObject(toOverMax("principal", maxLoanAmountOverride));
});

test("an override of zero in the pay plan allows no amount", async () => {
  const id = await addEmployee();
  await insertPayPlan({ db: seeded.db, employeeId: id, maxLoanAmountOverride: 0 });

  await expect(request(id, advance(1))).rejects.toMatchObject(toOverMax("principal", 0));
});

test("a plan that starts today in Manila counts from midnight there", async () => {
  const id = await addEmployee();
  await insertPayPlan({ db: seeded.db, employeeId: id, effectiveFrom: "2026-06-16", maxLoanAmountOverride: 50_000 });

  await expect(request(id, advance(50_001), "2026-06-15T15:59:59.999Z")).resolves.toMatchObject({ principal: 50_001 });
  await expect(request(id, advance(50_001), "2026-06-15T16:00:00.000Z")).rejects.toMatchObject(toOverMax("principal", 50_000));
});

test("a plan counts on its last day and not after it", async () => {
  const endedId = await addEmployee();
  const endingId = await addEmployee();
  await insertPayPlan({ db: seeded.db, employeeId: endedId, effectiveTo: "2026-06-14", maxLoanAmountOverride: 50_000 });
  await insertPayPlan({ db: seeded.db, employeeId: endingId, effectiveTo: "2026-06-15", maxLoanAmountOverride: 50_000 });

  await expect(request(endedId, advance(50_001))).resolves.toMatchObject({ principal: 50_001 });
  await expect(request(endingId, advance(50_001))).rejects.toMatchObject(toOverMax("principal", 50_000));
});

test("a new maximum counts from the moment it starts", async () => {
  const id = await addEmployee();
  await insertSetting({ db: seeded.db, key: "loan.maxAmount", value: 70_000, effectiveFrom: LATER });

  await expect(request(id, advance(70_001))).resolves.toMatchObject({ principal: 70_001 });
  await expect(request(id, advance(70_001), LATER)).rejects.toMatchObject(toOverMax("principal", 70_000));
});

test("the maximum setting is needed only without an override", async () => {
  const overrideId = await addEmployee();
  const plainId = await addEmployee();
  await insertPayPlan({ db: seeded.db, employeeId: overrideId, maxLoanAmountOverride: 500 });
  await insertPayPlan({ db: seeded.db, employeeId: plainId });
  await removeSettings("loan.maxAmount");

  await expect(request(overrideId, advance(500))).resolves.toMatchObject({ principal: 500 });
  await expect(request(plainId, advance(500))).rejects.toMatchObject(toNotSet("loan.maxAmount"));
});

test("an advance is saved without a term, method or rate, whatever term is sent", async () => {
  const id = await addEmployee();
  await removeSettings("loan.maxTermMonths", "loan.interestRatePct", "loan.interestMethod");

  const loan = await request(id, { type: "advance", principal: 300, termMonths: 99 });

  const saved = await seeded.db
    .selectFrom("loans")
    .select(["employee_id as employeeId", "status", "rate_pct as ratePct", "method", "term_months as termMonths", "created_at as createdAt"])
    .where("id", "=", loan.id)
    .executeTakeFirstOrThrow();
  expect(saved).toEqual({ employeeId: id, status: "requested", ratePct: 0, method: null, termMonths: null, createdAt: new Date(NOW) });
});

test("a loan needs a term before any other setting is read", async () => {
  const id = await addEmployee();
  await removeSettings("loan.maxTermMonths", "loan.interestRatePct", "loan.interestMethod");

  await expect(request(id, { type: "loan", principal: 300 })).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "validation", message: "A loan needs a term.", details: { field: "termMonths" } },
  });
});

test("the other settings are read in order: longest term, rate, method", async () => {
  const id = await addEmployee();
  const loan: TLoanRequest = { type: "loan", principal: 300, termMonths: 3 };
  await removeSettings("loan.maxTermMonths", "loan.interestRatePct", "loan.interestMethod");

  await expect(request(id, loan)).rejects.toMatchObject(toNotSet("loan.maxTermMonths"));
  await insertSetting({ db: seeded.db, key: "loan.maxTermMonths", value: 6 });
  await expect(request(id, loan)).rejects.toMatchObject(toNotSet("loan.interestRatePct"));
  await insertSetting({ db: seeded.db, key: "loan.interestRatePct", value: 2 });
  await expect(request(id, loan)).rejects.toMatchObject(toNotSet("loan.interestMethod"));
});

test("the longest term is allowed and one month more is refused", async () => {
  const id = await addEmployee();

  await expect(request(id, { type: "loan", principal: 600, termMonths: 6 })).resolves.toMatchObject({
    termMonths: 6,
    ratePct: 2,
    method: "flat",
    status: "requested",
  });

  await expect(request(id, { type: "loan", principal: 600, termMonths: 7 })).rejects.toMatchObject(toOverMax("termMonths", 6));
});

test("a rate counts from the moment it starts, not a millisecond before", async () => {
  const id = await addEmployee();
  const loan: TLoanRequest = { type: "loan", principal: 600, termMonths: 1 };
  await insertSetting({ db: seeded.db, key: "loan.interestRatePct", value: 5, effectiveFrom: LATER });

  await expect(request(id, loan)).resolves.toMatchObject({ ratePct: 2 });
  await expect(request(id, loan, LATER)).resolves.toMatchObject({ ratePct: 5 });
});

test("a rate with more decimals is rounded when it is saved", async () => {
  const id = await addEmployee();
  await insertSetting({ db: seeded.db, key: "loan.interestRatePct", value: 2.345, effectiveFrom: NOW });

  const loan = await request(id, { type: "loan", principal: 100_000, termMonths: 1 });

  expect(loan).toMatchObject({ ratePct: 2.35, preview: { totalInterest: 2350 } });
});

test("a rate of 1000 is refused by the database", async () => {
  const id = await addEmployee();
  await insertSetting({ db: seeded.db, key: "loan.interestRatePct", value: 1000, effectiveFrom: NOW });

  await expect(request(id, { type: "loan", principal: 300, termMonths: 1 })).rejects.toMatchObject({ code: "22003" });
});
