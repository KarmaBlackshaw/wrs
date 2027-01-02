import { randomUUID } from "node:crypto";
import type { TSettingKey } from "@wrs/contract/setting";
import { Kysely, PostgresDialect } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { createPool } from "../../../../db/createPool.ts";
import type { TLockedPayRun } from "../../../../domain/payRun/lockDraftPayRun.ts";
import { readPayLineFigures } from "../../../../domain/payRun/readPayLineFigures.ts";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayAdjustment } from "../../support/insertPayAdjustment.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayPlan, type TInsertPayPlanOptions } from "../../support/insertPayPlan.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readFigures } from "../../support/readFigures.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runHandler } from "../../support/runHandler.ts";
import { setActive } from "../../support/setActive.ts";

type TPlan = Omit<TInsertPayPlanOptions, "db" | "employeeId">;

const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027401";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027402";

const NO_PLAN = {
  statusCode: 422,
  body: { code: "reference.not_found", message: "The employee has no pay plan for this period.", details: { field: "employeeId" } },
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const addWithPlans = async (plans: readonly TPlan[]) => {
  const employeeId = randomUUID();
  await insertEmployee({ db: seeded.db, id: employeeId, roleId: BUILTIN_ROLE_IDS.cashier });

  for (const plan of plans) {
    await insertPayPlan({ db: seeded.db, employeeId, ...plan });
  }

  return employeeId;
};

const read = (employeeId: string) => readFigures({ db: seeded.db, employeeId });

const removeSettings = async (keys: readonly TSettingKey[]) => {
  await seeded.db.deleteFrom("settings").where("key", "in", keys).execute();
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the figures of somebody who does not drive come from the plan and the settings", async () => {
  const employeeId = await addPayEmployee({ db: seeded.db, plan: { rateBasis: "per_period", baseRate: 123_456, restWeekday: 0 } });

  const figures = await read(employeeId);

  expect(figures).toEqual({
    rateBasis: "per_period",
    baseRate: 123_456,
    capPct: "30",
    quota: 100,
    incentivePerContainer: 500,
    workingDays: 6,
    leave: { paid: 0, unpaid: 0 },
    daysOverride: null,
    adjustmentsTotal: 0,
    debts: [],
    rider: undefined,
  });
});

describe("the plan", () => {
  test.each<{ name: string; plans: TPlan[]; baseRate: number }>([
    {
      name: "that started last, of two that cover the last day",
      plans: [{ baseRate: 100 }, { baseRate: 200, effectiveFrom: "2026-06-07" }],
      baseRate: 200,
    },
    {
      name: "with the higher id, of two that started on one day",
      plans: [
        { id: HIGH_ID, baseRate: 300 },
        { id: LOW_ID, baseRate: 400 },
      ],
      baseRate: 300,
    },
    {
      name: "that still covers the last day, not a later one that ended the day before",
      plans: [{ baseRate: 100 }, { baseRate: 200, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-06" }],
      baseRate: 100,
    },
    { name: "that ends on the last day", plans: [{ baseRate: 500, effectiveTo: "2026-06-07" }], baseRate: 500 },
    {
      name: "of the last day, not one that starts after it",
      plans: [{ baseRate: 100 }, { baseRate: 900, effectiveFrom: "2026-06-08" }],
      baseRate: 100,
    },
  ])("is the one $name", async ({ plans, baseRate }) => {
    const employeeId = await addWithPlans(plans);

    const figures = await read(employeeId);

    expect(figures.baseRate).toBe(baseRate);
  });

  test.each<{ name: string; plans: TPlan[] }>([
    { name: "there is none", plans: [] },
    { name: "it ended the day before the last day", plans: [{ effectiveTo: "2026-06-06" }] },
    { name: "it starts after the last day", plans: [{ effectiveFrom: "2026-06-08" }] },
  ])("is missing when $name", async ({ plans }) => {
    const employeeId = await addWithPlans(plans);

    await expect(read(employeeId)).rejects.toMatchObject(NO_PLAN);
  });

  test.each([
    { planCap: undefined, capPct: "30" },
    { planCap: 12.75, capPct: "12.75" },
    { planCap: 0, capPct: "0.00" },
  ])("a cap of $planCap in the plan gives $capPct", async ({ planCap, capPct }) => {
    const employeeId = await addWithPlans([{ deductionCapPct: planCap }]);

    const figures = await read(employeeId);

    expect(figures.capPct).toBe(capPct);
  });

  test.each([
    { value: 7, quota: 7, incentivePerContainer: 11 },
    { value: 0, quota: 0, incentivePerContainer: 0 },
  ])("its quota $quota and amount $incentivePerContainer win over the settings", async ({ quota, incentivePerContainer }) => {
    const employeeId = await addWithPlans([{ quota, incentivePerContainer }]);

    const figures = await read(employeeId);

    expect(figures).toMatchObject({ quota, incentivePerContainer });
  });
});

describe("the settings", () => {
  test.each([
    { effectiveFrom: "2026-06-07T15:59:59.998Z", isRead: true },
    { effectiveFrom: "2026-06-07T15:59:59.999Z", isRead: true },
    { effectiveFrom: "2026-06-07T16:00:00.000Z", isRead: false },
  ])("are read at the end of the last day, so one set at $effectiveFrom counts: $isRead", async ({ effectiveFrom, isRead }) => {
    const { db } = seeded;
    await insertSetting({ db, key: "pay.deductionCapPct", value: 41, effectiveFrom });
    await insertSetting({ db, key: "rider.dailyQuota", value: 42, effectiveFrom });
    await insertSetting({ db, key: "rider.incentivePerContainer", value: 43, effectiveFrom });
    const employeeId = await addWithPlans([{}]);

    const figures = await read(employeeId);

    const expected = isRead ? { capPct: "41", quota: 42, incentivePerContainer: 43 } : { capPct: "30", quota: 100, incentivePerContainer: 500 };
    expect(figures).toMatchObject(expected);
  });

  test("keep every decimal of the cap", async () => {
    await insertSetting({ db: seeded.db, key: "pay.deductionCapPct", value: 1.005, effectiveFrom: "2026-01-01T00:00:00Z" });
    const employeeId = await addWithPlans([{}]);

    const figures = await read(employeeId);

    expect(figures.capPct).toBe("1.005");
  });

  test.each<{ missing: TSettingKey[]; key: TSettingKey }>([
    { missing: ["pay.deductionCapPct"], key: "pay.deductionCapPct" },
    { missing: ["pto.daysPerYear"], key: "pto.daysPerYear" },
    { missing: ["rider.dailyQuota"], key: "rider.dailyQuota" },
    { missing: ["rider.incentivePerContainer"], key: "rider.incentivePerContainer" },
    { missing: ["rider.incentivePerContainer", "rider.dailyQuota", "pto.daysPerYear", "pay.deductionCapPct"], key: "pay.deductionCapPct" },
    { missing: ["rider.incentivePerContainer", "rider.dailyQuota", "pto.daysPerYear"], key: "pto.daysPerYear" },
    { missing: ["rider.incentivePerContainer", "rider.dailyQuota"], key: "rider.dailyQuota" },
  ])("without $missing the error names $key", async ({ missing, key }) => {
    const employeeId = await addWithPlans([{}]);
    await removeSettings(missing);

    await expect(read(employeeId)).rejects.toMatchObject({
      statusCode: 422,
      body: { code: "setting.not_set", message: `Setting ${key} is not set.`, details: { key } },
    });
  });

  test("need the cap also when the plan has its own", async () => {
    const employeeId = await addWithPlans([{ deductionCapPct: 10 }]);
    await removeSettings(["pay.deductionCapPct"]);

    await expect(read(employeeId)).rejects.toMatchObject({ body: { details: { key: "pay.deductionCapPct" } } });
  });

  test("do not need what the plan holds", async () => {
    const employeeId = await addWithPlans([{ quota: 1, incentivePerContainer: 2, ptoDaysOverride: 3 }]);
    await removeSettings(["pto.daysPerYear", "rider.dailyQuota", "rider.incentivePerContainer"]);

    const figures = await read(employeeId);

    expect(figures).toMatchObject({ quota: 1, incentivePerContainer: 2, capPct: "30" });
  });
});

describe("the rider figures", () => {
  const NOTHING = { deliveredByDay: [], credit: { outstanding: 0, given: 0, applied: 0 } };

  test.each<{ role: "rider" | "washer" | "cashier"; effect?: "grant" | "remove"; isRider: boolean }>([
    { role: "rider", isRider: true },
    { role: "rider", effect: "remove", isRider: false },
    { role: "washer", effect: "grant", isRider: true },
    { role: "cashier", isRider: false },
  ])("of a $role with trips.drive $effect are there: $isRider", async ({ role, effect, isRider }) => {
    const { db } = seeded;
    const employeeId = await addPayEmployee({ db, role });

    if (effect) {
      await db.insertInto("employee_permission_overrides").values({ employee_id: employeeId, permission: "trips.drive", effect }).execute();
    }

    const figures = await read(employeeId);

    expect(figures.rider).toEqual(isRider ? NOTHING : undefined);
  });

  test("are there for a rider who is no longer active", async () => {
    const employeeId = await addPayEmployee({ db: seeded.db, role: "rider" });
    await setActive({ db: seeded.db, employeeId, isActive: false });

    const figures = await read(employeeId);

    expect(figures.rider).toEqual(NOTHING);
  });
});

test("the days changed by hand and the adjustments are those of this run and this employee", async () => {
  const { db } = seeded;
  const employeeId = await addWithPlans([{}]);
  const otherId = await addWithPlans([{}]);
  const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  const otherRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31" });
  await insertPayLine({ db, runId, employeeId, daysWorkedOverride: 4 });
  await insertPayLine({ db, runId, employeeId: otherId, daysWorkedOverride: 2 });
  await insertPayLine({ db, runId: otherRunId, employeeId, daysWorkedOverride: 6 });
  await insertPayAdjustment({ db, runId, employeeId, amount: 700 });
  await insertPayAdjustment({ db, runId, employeeId, amount: -200 });
  await insertPayAdjustment({ db, runId: otherRunId, employeeId, amount: 9000 });
  await insertPayAdjustment({ db, runId, employeeId: otherId, amount: 8000 });

  const figures = await readFigures({ db, employeeId, runId });

  expect(figures).toMatchObject({ daysOverride: 4, adjustmentsTotal: 500 });
});

test("days changed by hand in an older run are not read for a run without them", async () => {
  const { db } = seeded;
  const employeeId = await addWithPlans([{}]);
  const olderRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  await insertPayLine({ db, runId: olderRunId, employeeId, daysWorkedOverride: 3 });

  const figures = await read(employeeId);

  expect(figures.daysOverride).toBeNull();
});

test("a line with days changed to 0 keeps the 0", async () => {
  const { db } = seeded;
  const employeeId = await addWithPlans([{}]);
  const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  await insertPayLine({ db, runId, employeeId, daysWorkedOverride: 0 });

  const figures = await readFigures({ db, employeeId, runId });

  expect(figures.daysOverride).toBe(0);
});

test("one statement reads every figure, after the one that reads the permissions", async () => {
  const employeeId = await addPayEmployee({ db: seeded.db, role: "rider" });
  const statements: string[] = [];

  const db = new Kysely<TDatabase>({
    dialect: new PostgresDialect({ pool: createPool(seeded.url) }),
    log: (event) => {
      if (event.level === "query") {
        statements.push(event.query.sql);
      }
    },
  });
  const actorId = await readEmployeeId({ db: seeded.db, username: "owner" });

  const ran = await runHandler({
    db,
    actorId,
    run: async (ctx) => {
      const before = statements.length;
      const run: TLockedPayRun = { id: randomUUID(), frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
      await readPayLineFigures(ctx, { run, employeeId });

      return statements.slice(before);
    },
  });
  await db.destroy();

  expect(ran).toHaveLength(2);
});
