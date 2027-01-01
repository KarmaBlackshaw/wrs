import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { previewAbsence } from "../../../../domain/absence/previewAbsence.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const SATURDAY = "2026-06-20";
const SUNDAY = "2026-06-21";

const toId = (n: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f00000267${n.toString().padStart(2, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let ids = 0;

const nextId = () => {
  ids += 1;

  return toId(ids);
};

const addEmployee = async ({
  id = nextId(),
  roleId = BUILTIN_ROLE_IDS.rider,
  firstName,
  lastName,
}: { id?: string; roleId?: string; firstName?: string; lastName?: string } = {}) => {
  await insertEmployee({ db: seeded.db, id, roleId, firstName, lastName });

  return id;
};

const addCustomer = async (riderId: string, id = nextId()) => {
  await insertCustomer({ db: seeded.db, id, riderId });

  return id;
};

const preview = (employeeId: string, { from = SATURDAY, to = SUNDAY }: { from?: string; to?: string } = {}) =>
  runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => previewAbsence(ctx, { body: { employeeId, from, to } }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await db.deleteFrom("coverage_assignments").execute();
  await db.deleteFrom("absences").execute();
  await db.updateTable("customers").set({ rider_id: null }).execute();
  await db.deleteFrom("employee_permission_overrides").where("permission", "=", "trips.drive").execute();
});

beforeEach(async () => {
  await seeded.db.updateTable("employees").set({ active: false }).where("id", "!=", ownerId).execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("customers in id order go to the riders in turn, riders by last name as people read them", async () => {
  const absentId = await addEmployee();
  const zamoraId = await addEmployee({ firstName: "Asa", lastName: "zamora" });
  const nanduId = await addEmployee({ firstName: "Bea", lastName: "Ñandu" });
  const customerIds = [1, 2, 3, 4, 5].map((n) => toId(90 + n));

  for (const id of customerIds.toReversed()) {
    await addCustomer(absentId, id);
  }

  const { assignments, riders } = await preview(absentId);

  const nandu = { coveringRiderId: nanduId, coveringRiderName: "Bea Ñandu" };
  const zamora = { coveringRiderId: zamoraId, coveringRiderName: "Asa zamora" };

  expect(riders).toEqual([
    { id: nanduId, name: "Bea Ñandu" },
    { id: zamoraId, name: "Asa zamora" },
  ]);

  expect(assignments).toEqual(
    [nandu, zamora, nandu, zamora, nandu].map((rider, index) => ({ customerId: customerIds[index], customerName: "Ana Cruz", ...rider }))
  );
});

test("riders with one last name go by first name, then by id", async () => {
  const absentId = await addEmployee();
  const lastId = await addEmployee({ id: toId(83), firstName: "Cora", lastName: "Reyes" });
  const higherId = await addEmployee({ id: toId(82), firstName: "Bea", lastName: "Reyes" });
  const lowerId = await addEmployee({ id: toId(81), firstName: "Bea", lastName: "Reyes" });

  const { riders } = await preview(absentId);

  expect(riders.map(({ id }) => id)).toEqual([lowerId, higherId, lastId]);
});

test("a customer is shared out when the next delivery is due by the last day or is unknown", async () => {
  const { db } = seeded;
  const absentId = await addEmployee();
  await addEmployee();

  const delivered = async (interval: number | null) => {
    const id = await addCustomer(absentId);
    await db.updateTable("customers").set({ delivery_interval_days: interval }).where("id", "=", id).execute();
    await insertDelivery({ db, customerId: id, amount: 100, createdAt: "2026-06-15T04:00:00Z" });

    return id;
  };
  const beforeLastDayId = await delivered(5);
  const onLastDayId = await delivered(7);
  await delivered(8);
  const noIntervalId = await delivered(null);
  const neverDeliveredId = await addCustomer(absentId);
  const pendingId = nextId();
  await insertCustomer({ db, id: pendingId, riderId: absentId, status: "pending" });

  const { assignments } = await preview(absentId, { from: SATURDAY, to: "2026-06-22" });

  expect(assignments.map(({ customerId }) => customerId)).toEqual([beforeLastDayId, onLastDayId, noIntervalId, neverDeliveredId, pendingId]);
});

test("customers due and no rider is a conflict with the count", async () => {
  const absentId = await addEmployee();
  await addCustomer(absentId);
  await addCustomer(absentId);

  await expect(preview(absentId)).rejects.toMatchObject({
    statusCode: 409,
    body: { code: "conflict", message: "No other rider is working that day.", details: { customers: 2 } },
  });
});

test("with no customer due the riders are listed, also when there is none", async () => {
  const absentId = await addEmployee();

  const alone = await preview(absentId);
  const riderId = await addEmployee();
  const helped = await preview(absentId);

  expect(alone).toEqual({ assignments: [], riders: [] });
  expect(helped).toEqual({ assignments: [], riders: [{ id: riderId, name: "Asa King" }] });
});

test("only active riders who may drive, are present and work on the first day can cover", async () => {
  const { db } = seeded;
  const absentId = await addEmployee();

  const addRider = async (plan?: { restWeekday: number; effectiveFrom?: string; effectiveTo?: string }) => {
    const id = await addEmployee();

    if (plan) {
      await insertPayPlan({ db, employeeId: id, ...plan });
    }

    return id;
  };

  const addAway = async (from: string, to: string) => {
    const id = await addRider();
    await insertAbsence({ db, id: nextId(), employeeId: id, from, to });

    return id;
  };

  const freeId = await addRider();
  const inactiveId = await addRider();
  await db.updateTable("employees").set({ active: false }).where("id", "=", inactiveId).execute();
  await addEmployee({ roleId: BUILTIN_ROLE_IDS.washer });
  const removedId = await addRider();
  const grantedId = await addEmployee({ roleId: BUILTIN_ROLE_IDS.washer });

  await db
    .insertInto("employee_permission_overrides")
    .values([
      { employee_id: removedId, permission: "trips.drive", effect: "remove" },
      { employee_id: grantedId, permission: "trips.drive", effect: "grant" },
    ])
    .execute();

  const backId = await addAway("2026-06-18", "2026-06-19");
  await addAway("2026-06-19", SATURDAY);
  await addAway(SUNDAY, "2026-06-23");
  const leavingId = await addAway("2026-06-22", "2026-06-23");
  await addRider({ restWeekday: 6 });
  const restsSecondDayId = await addRider({ restWeekday: 0 });
  const laterPlanId = await addRider({ restWeekday: 6, effectiveFrom: "2026-06-22" });
  const changedId = await addRider({ restWeekday: 1, effectiveTo: "2026-06-19" });
  await insertPayPlan({ db, employeeId: changedId, effectiveFrom: SATURDAY, restWeekday: 6 });

  const { riders } = await preview(absentId);

  expect(riders.map(({ id }) => id)).toEqual([freeId, grantedId, backId, leavingId, restsSecondDayId, laterPlanId]);
});

test("the plan of the first day decides who rests, also when the plan changes before the last day", async () => {
  const { db } = seeded;
  const absentId = await addEmployee();
  const riderId = await addEmployee();
  await insertPayPlan({ db, employeeId: riderId, effectiveTo: SATURDAY });
  await insertPayPlan({ db, employeeId: riderId, effectiveFrom: SUNDAY, restWeekday: 6 });

  const { riders } = await preview(absentId);

  expect(riders.map(({ id }) => id)).toEqual([riderId]);
});

test("an absent employee who is no longer active still gets a proposal", async () => {
  const absentId = await addEmployee();
  const riderId = await addEmployee();
  const customerId = await addCustomer(absentId);
  await seeded.db.updateTable("employees").set({ active: false }).where("id", "=", absentId).execute();

  const { assignments } = await preview(absentId);

  expect(assignments).toMatchObject([{ customerId, coveringRiderId: riderId }]);
});

test("the days are checked before the employee, and an unknown employee is refused", async () => {
  const unknownId = toId(99);

  await expect(preview(unknownId, { from: SUNDAY, to: SATURDAY })).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "validation", message: "The absence must end on or after its first day.", details: { field: "to" } },
  });

  await expect(preview(unknownId)).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "Employee not found.", details: { field: "employeeId" } },
  });
});
