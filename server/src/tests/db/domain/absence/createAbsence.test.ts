import type { TAbsenceCreate } from "@wrs/contract/employee";
import { DatabaseError } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createAbsence } from "../../../../domain/absence/createAbsence.ts";
import { commitDistribution } from "../../../../domain/customer/commitDistribution.ts";
import { updateCustomer } from "../../../../domain/customer/updateCustomer.ts";
import { recordReceivablePayment } from "../../../../domain/receivable/recordReceivablePayment.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const NOW = new Date("2026-06-15T04:00:00.000Z");

const toId = (n: number) => `7a1e0c52-0b0d-4c1e-9d3a-5fabcdef${n.toString().padStart(4, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let ids = 0;

const nextId = () => {
  ids += 1;

  return toId(ids);
};

const addEmployee = async (roleId: string = BUILTIN_ROLE_IDS.rider, id = nextId()) => {
  await insertEmployee({ db: seeded.db, id, roleId });

  return id;
};

const addCustomer = async (riderId: string, id = nextId()) => {
  await insertCustomer({ db: seeded.db, id, riderId });

  return id;
};

const addAbsence = async (employeeId: string, from: string, to: string, id = nextId()) => {
  await insertAbsence({ db: seeded.db, id, employeeId, from, to });

  return id;
};

const create = ({ employeeId, from = "2026-06-20", to = from, coverage = [] }: Partial<TAbsenceCreate> & Pick<TAbsenceCreate, "employeeId">) =>
  runHandler({ db: seeded.db, actorId: ownerId, now: NOW, run: (ctx) => createAbsence(ctx, { body: { employeeId, from, to, coverage } }) });

const toOutcome = async (run: () => Promise<unknown>) => {
  try {
    await run();

    return "done";
  } catch (error) {
    if (error instanceof DomainError) {
      return error.body.code;
    }

    if (error instanceof DatabaseError) {
      return error.code;
    }

    throw error;
  }
};

const readAbsencesOf = (employeeId: string) => seeded.db.selectFrom("absences").select(["id", "from", "to"]).where("employee_id", "=", employeeId).execute();

const readCoverageOf = (employeeId: string) =>
  seeded.db
    .selectFrom("coverage_assignments as c")
    .innerJoin("absences as a", "a.id", "c.absence_id")
    .select(["c.customer_id as customerId", "c.covering_rider_id as coveringRiderId"])
    .where("a.employee_id", "=", employeeId)
    .orderBy("c.customer_id")
    .execute();

const readRiderOf = async (customerId: string) => {
  const { riderId } = await seeded.db.selectFrom("customers").select("rider_id as riderId").where("id", "=", customerId).executeTakeFirstOrThrow();

  return riderId;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  await seeded.db.deleteFrom("coverage_assignments").execute();
  await seeded.db.deleteFrom("absences").execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the absence and its cover are saved and returned", async () => {
  const absentId = await addEmployee();
  const riderId = await addEmployee();
  const firstId = await addCustomer(absentId);
  const secondId = await addCustomer(absentId);

  const coverage = [
    { customerId: firstId, coveringRiderId: riderId },
    { customerId: secondId, coveringRiderId: riderId },
  ];

  const absence = await create({ employeeId: absentId, coverage });

  const { createdBy, createdAt } = await seeded.db
    .selectFrom("absences")
    .select(["created_by as createdBy", "created_at as createdAt"])
    .where("id", "=", absence.id)
    .executeTakeFirstOrThrow();
  const saved = await readCoverageOf(absentId);

  expect(absence).toEqual({
    id: absence.id,
    employeeId: absentId,
    employeeName: "Asa King",
    from: "2026-06-20",
    to: "2026-06-20",
    days: 1,
    createdByName: "Demo Owner",
    createdAt: NOW.toISOString(),
  });

  expect({ createdBy, createdAt }).toEqual({ createdBy: ownerId, createdAt: NOW });
  expect(saved).toEqual(coverage);
});

test("an employee who is not a rider is absent without cover", async () => {
  const washerId = await addEmployee(BUILTIN_ROLE_IDS.washer);

  const absence = await create({ employeeId: washerId });

  expect(absence).toMatchObject({ employeeId: washerId, days: 1 });
});

test("one shared day at either end is an overlap, and the next day is not", async () => {
  const absentId = await addEmployee();
  const existingId = await addAbsence(absentId, "2026-06-20", "2026-06-22");
  const overlap = { statusCode: 409, body: { code: "conflict", details: { absenceId: existingId, from: "2026-06-20", to: "2026-06-22" } } };

  await expect(create({ employeeId: absentId, from: "2026-06-18", to: "2026-06-20" })).rejects.toMatchObject(overlap);
  await expect(create({ employeeId: absentId, from: "2026-06-22", to: "2026-06-24" })).rejects.toMatchObject(overlap);
  await expect(create({ employeeId: absentId, from: "2026-06-18", to: "2026-06-19" })).resolves.toMatchObject({ days: 2 });
  await expect(create({ employeeId: absentId, from: "2026-06-23", to: "2026-06-24" })).resolves.toMatchObject({ days: 2 });
});

test("the overlap that starts first is named, then the lower id", async () => {
  const absentId = await addEmployee();
  const lowerId = nextId();
  const higherId = nextId();
  const lateId = nextId();
  await addAbsence(absentId, "2026-06-25", "2026-06-25", lateId);
  await addAbsence(absentId, "2026-06-20", "2026-06-21", higherId);
  await addAbsence(absentId, "2026-06-20", "2026-06-20", lowerId);

  const call = create({ employeeId: absentId, from: "2026-06-20", to: "2026-06-25" });

  await expect(call).rejects.toMatchObject({ body: { details: { absenceId: lowerId } } });
});

test("an end before the start is refused before the employee is looked up", async () => {
  const call = create({ employeeId: toId(9999), from: "2026-06-21", to: "2026-06-20" });

  await expect(call).rejects.toMatchObject({ statusCode: 422, body: { code: "validation", details: { field: "to" } } });
});

test("bad cover is refused: repeated customer, stranger, then rider, and nothing is saved", async () => {
  const absentId = await addEmployee();
  const riderId = await addEmployee();
  const washerId = await addEmployee(BUILTIN_ROLE_IDS.washer);
  const ownId = await addCustomer(absentId);
  const secondId = await addCustomer(absentId);
  const strangerId = await addCustomer(riderId);
  const otherStrangerId = await addCustomer(riderId);
  const cover = (customerId: string, coveringRiderId: string) => ({ customerId, coveringRiderId });
  const call = (coverage: TAbsenceCreate["coverage"]) => create({ employeeId: absentId, coverage });

  const toRefusal = (code: string, message: string, details: Record<string, string>) => ({
    statusCode: 422,
    body: { code, message, details: { field: "coverage", ...details } },
  });
  const toStranger = (customerId: string) => toRefusal("reference.not_found", "This customer isn't assigned to the absent rider.", { customerId });
  const toUnfit = (coveringRiderId: string) => toRefusal("reference.not_found", "The selected rider can't cover that day.", { coveringRiderId });

  await expect(call([cover(strangerId, riderId), cover(strangerId, riderId)])).rejects.toMatchObject(
    toRefusal("validation", "A customer can only be covered by one rider.", {})
  );

  await expect(call([cover(ownId, washerId), cover(otherStrangerId, riderId), cover(strangerId, riderId)])).rejects.toMatchObject(toStranger(otherStrangerId));
  await expect(call([cover(ownId, riderId), cover(secondId, washerId)])).rejects.toMatchObject(toUnfit(washerId));
  await expect(call([cover(ownId, absentId)])).rejects.toMatchObject(toUnfit(absentId));
  await expect(call([cover(ownId.toUpperCase(), riderId)])).rejects.toMatchObject(toStranger(ownId.toUpperCase()));
  await expect(call([cover(ownId, riderId.toUpperCase())])).rejects.toMatchObject(toUnfit(riderId.toUpperCase()));
  await expect(call([cover(ownId, riderId), cover(ownId.toUpperCase(), riderId)])).rejects.toMatchObject(toStranger(ownId.toUpperCase()));

  const saved = await readAbsencesOf(absentId);
  expect(saved).toEqual([]);
});

test("an overlap is reported before bad cover, and the employee id may be in capitals", async () => {
  const absentId = await addEmployee();

  await expect(create({ employeeId: absentId.toUpperCase() })).resolves.toMatchObject({ employeeId: absentId });

  await expect(create({ employeeId: absentId, coverage: [{ customerId: toId(9999), coveringRiderId: absentId }] })).rejects.toMatchObject({
    statusCode: 409,
    body: { code: "conflict" },
  });
});

test("the days leave out rest days and follow a change of plan", async () => {
  const { db } = seeded;
  const absentId = await addEmployee();
  await insertPayPlan({ db, employeeId: absentId, effectiveTo: "2026-06-21", restWeekday: 0 });
  await insertPayPlan({ db, employeeId: absentId, effectiveFrom: "2026-06-22", restWeekday: 1 });

  const absence = await create({ employeeId: absentId, from: "2026-06-19", to: "2026-06-23" });

  expect(absence.days).toBe(3);
});

test("of two absences of one person at once only one is saved", async () => {
  const { db } = seeded;
  const absentId = await addEmployee();
  const held = await holdTransaction(db);
  await held.selectFrom("employees").select("id").where("id", "=", absentId).forUpdate().execute();
  const attempt = () => toOutcome(() => create({ employeeId: absentId }));

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: attempt, second: attempt });

  const saved = await readAbsencesOf(absentId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.toSorted()).toEqual(["conflict", "done"]);
  expect(saved).toHaveLength(1);
});

const prepareMove = async (absentRoleId: string = BUILTIN_ROLE_IDS.rider) => {
  const absentId = await addEmployee(absentRoleId);
  const coveringId = await addEmployee();
  const otherOwnerId = await addEmployee(BUILTIN_ROLE_IDS.owner);
  const movedId = await addCustomer(absentId);
  const absence = () => create({ employeeId: absentId, coverage: [{ customerId: movedId, coveringRiderId: coveringId }] });

  const commit = (assignments: { customerId: string; riderId: string }[]) =>
    runHandler({ db: seeded.db, actorId: otherOwnerId, run: (ctx) => commitDistribution(ctx, { body: { assignments } }) });
  const update = (actorId: string) => runHandler({ db: seeded.db, actorId, run: (ctx) => updateCustomer(ctx, { id: movedId, body: { riderId: coveringId } }) });

  return { absentId, coveringId, otherOwnerId, movedId, absence, commit, update };
};

const holdEmployee = async (id: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("employees").select("id").where("id", "=", id).forUpdate().execute();

  return held;
};

test("an absence and a distribution that both move riders can block each other, and one saves nothing", async () => {
  const { absentId, coveringId, movedId, absence, commit } = await prepareMove();
  const previousId = await addEmployee();
  const takenId = await addCustomer(previousId);
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () =>
      toOutcome(() =>
        commit([
          { customerId: takenId, riderId: absentId },
          { customerId: movedId, riderId: coveringId },
        ])
      ),
  });

  const [absenceOutcome] = responses;
  const absences = await readAbsencesOf(absentId);
  const coverage = await readCoverageOf(absentId);
  const riderIds = [await readRiderOf(takenId), await readRiderOf(movedId)];

  const saved =
    absenceOutcome === "done"
      ? { count: 1, coverage: [{ customerId: movedId, coveringRiderId: coveringId }], riderIds: [previousId, absentId] }
      : { count: 0, coverage: [], riderIds: [absentId, coveringId] };
  expect(areWaiting).toEqual([true, true]);
  expect(responses.toSorted()).toEqual(["40P01", "done"]);
  expect({ count: absences.length, coverage, riderIds }).toEqual(saved);
});

test("a distribution that only moves the customer away does not wait for an open absence", async () => {
  const { coveringId, movedId, absence, commit } = await prepareMove();
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () => toOutcome(() => commit([{ customerId: movedId, riderId: coveringId }])),
  });

  const riderId = await readRiderOf(movedId);
  expect(areWaiting).toEqual([true, false]);
  expect(responses).toEqual(["done", "done"]);
  expect(riderId).toBe(coveringId);
});

test("an absence that waits for a customer who is being moved still succeeds", async () => {
  const { absentId, coveringId, otherOwnerId, movedId, absence, commit } = await prepareMove();
  const held = await holdEmployee(otherOwnerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(() => commit([{ customerId: movedId, riderId: coveringId }])),
    second: () => toOutcome(absence),
  });

  const coverage = await readCoverageOf(absentId);
  const riderId = await readRiderOf(movedId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(coverage).toEqual([{ customerId: movedId, coveringRiderId: coveringId }]);
  expect(riderId).toBe(coveringId);
});

test("an update that only moves the customer away does not wait for an open absence", async () => {
  const { absentId, coveringId, otherOwnerId, movedId, absence, update } = await prepareMove();
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () => toOutcome(() => update(otherOwnerId)),
  });

  const coverage = await readCoverageOf(absentId);
  const riderId = await readRiderOf(movedId);
  expect(areWaiting).toEqual([true, false]);
  expect(responses).toEqual(["done", "done"]);
  expect(coverage).toEqual([{ customerId: movedId, coveringRiderId: coveringId }]);
  expect(riderId).toBe(coveringId);
});

test("an absence and an update that the absent person sends can block each other, and one saves nothing", async () => {
  const { absentId, coveringId, movedId, absence, update } = await prepareMove(BUILTIN_ROLE_IDS.owner);
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () => toOutcome(() => update(absentId)),
  });

  const [absenceOutcome] = responses;
  const absences = await readAbsencesOf(absentId);
  const coverage = await readCoverageOf(absentId);
  const riderId = await readRiderOf(movedId);
  const ownerships = await seeded.db.selectFrom("customer_ownerships").select("by_employee_id as byId").where("customer_id", "=", movedId).execute();

  const saved =
    absenceOutcome === "done"
      ? { count: 1, coverage: [{ customerId: movedId, coveringRiderId: coveringId }], riderId: absentId, ownerships: [] }
      : { count: 0, coverage: [], riderId: coveringId, ownerships: [{ byId: absentId }] };
  expect(areWaiting).toEqual([true, true]);
  expect(responses.toSorted()).toEqual(["40P01", "done"]);
  expect({ count: absences.length, coverage, riderId, ownerships }).toEqual(saved);
});

test("an absence and a payment that the absent person takes for a covered customer can block each other, and one saves nothing", async () => {
  const { absentId, coveringId, movedId, absence } = await prepareMove(BUILTIN_ROLE_IDS.owner);
  await insertCreditAdjustment({ db: seeded.db, customerId: movedId, amount: 1000, createdAt: "2026-06-01T00:00:00Z" });

  const payment = () =>
    runHandler({
      db: seeded.db,
      actorId: absentId,
      now: NOW,
      run: (ctx) => recordReceivablePayment(ctx, { body: { customerId: movedId, amount: 400, method: "cash" } }),
    });
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () => toOutcome(payment),
  });

  const [absenceOutcome] = responses;
  const absences = await readAbsencesOf(absentId);
  const coverage = await readCoverageOf(absentId);
  const payments = await seeded.db.selectFrom("payments").select(["amount", "collected_by as collectedBy"]).where("customer_id", "=", movedId).execute();

  const saved =
    absenceOutcome === "done"
      ? { count: 1, coverage: [{ customerId: movedId, coveringRiderId: coveringId }], payments: [] }
      : { count: 0, coverage: [], payments: [{ amount: 400, collectedBy: absentId }] };
  expect(areWaiting).toEqual([true, true]);
  expect(responses.toSorted()).toEqual(["40P01", "done"]);
  expect({ count: absences.length, coverage, payments }).toEqual(saved);
});

test("two absences where each person covers the other can block each other, and one is saved", async () => {
  const { absentId, coveringId, movedId, absence } = await prepareMove();
  const otherId = await addCustomer(coveringId);
  const reverse = () => create({ employeeId: coveringId, coverage: [{ customerId: otherId, coveringRiderId: absentId }] });
  const held = await holdEmployee(ownerId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () => toOutcome(absence),
    second: () => toOutcome(reverse),
  });

  const [absenceOutcome] = responses;
  const first = await readAbsencesOf(absentId);
  const second = await readAbsencesOf(coveringId);
  const counts = [first.length, second.length];
  const coverage = [await readCoverageOf(absentId), await readCoverageOf(coveringId)];

  const saved =
    absenceOutcome === "done"
      ? { counts: [1, 0], coverage: [[{ customerId: movedId, coveringRiderId: coveringId }], []] }
      : { counts: [0, 1], coverage: [[], [{ customerId: otherId, coveringRiderId: absentId }]] };
  expect(areWaiting).toEqual([true, true]);
  expect(responses.toSorted()).toEqual(["40P01", "done"]);
  expect({ counts, coverage }).toEqual(saved);
});
