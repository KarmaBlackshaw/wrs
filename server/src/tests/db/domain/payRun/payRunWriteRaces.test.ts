import { randomUUID } from "node:crypto";
import { payRunDetailSchema, type TPayRunCreate } from "@wrs/contract/payroll";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addTwoDraftPayCase } from "../../support/addTwoDraftPayCase.ts";
import { addWorkedPayCase } from "../../support/addWorkedPayCase.ts";
import { attempt } from "../../support/attempt.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import {
  ADD_PAY_ADJUSTMENT_WRITE,
  DISMISS_PAY_RUN_SHORTAGE_WRITE,
  EXCLUDE_PAY_RUN_SHORTAGE_WRITE,
  PAY_RUN_WRITES,
  UPDATE_PAY_LINE_DAYS_WRITE,
} from "../../support/payRunWrites.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPayTables } from "../../support/readPayTables.ts";
import { readShortageMarks } from "../../support/readShortageMarks.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

type TRawArgsOptions = { fn: TPortedRpcName; id: string | null; second: string | null; body: unknown };

const NOW = "2026-06-15T04:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
const SETTLES = ["exclude", "dismiss"] as const;
const FINALIZED = { code: "payroll.finalized", message: "This pay run is finalized." };
const NOT_IN_RUN = { code: "shortage.not_in_run", message: "This shortage is not a deduction in this pay run." };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let calls: ReturnType<typeof toPayRunCalls>;

const toRawArgs = ({ fn, id, second, body }: TRawArgsOptions) => {
  if (fn === "add_pay_adjustment") {
    return { id, body };
  }

  if (fn === "update_pay_line_days") {
    return { id, employee_id: second, body };
  }

  return { id, shortage_id: second, body };
};

const sendRaw = (fn: TPortedRpcName, rawArgs: unknown) => runRpc({ db: seeded.db, fn, rawArgs, actorId: ownerId, now: new Date(NOW) });

const sendRpc = (options: TRawArgsOptions) => sendRaw(options.fn, toRawArgs(options));

const addDraft = async () => {
  const payCase = await addWorkedPayCase(seeded.db);
  const { id } = await calls.create(WEEK);

  return { ...payCase, calls, id };
};

const readStoredLine = (runId: string, employeeId: string) =>
  seeded.db.selectFrom("pay_lines").selectAll().where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

const holdShortage = async (shortageId: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("shortages").select("id").where("id", "=", shortageId).forUpdate().execute();

  return held;
};

const holdLine = async (runId: string, employeeId: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("pay_lines").select("run_id").where("run_id", "=", runId).where("employee_id", "=", employeeId).forUpdate().execute();

  return held;
};

const SAVES = [
  {
    fn: "add_pay_adjustment",
    net: 55_642,
    bodyField: "body",
    toCall: (payCase: Awaited<ReturnType<typeof addDraft>>) => ({
      second: null,
      body: { employeeId: payCase.employeeId.toUpperCase(), amount: 1300, reason: "  Bonus  " },
    }),
    shortage: {},
  },
  {
    fn: "update_pay_line_days",
    net: 34_328,
    bodyField: "daysWorked",
    toCall: (payCase: Awaited<ReturnType<typeof addDraft>>) => ({ second: payCase.employeeId, body: { daysWorked: 4 } }),
    shortage: {},
  },
  {
    fn: "exclude_pay_run_shortage",
    net: 57_442,
    bodyField: "reason",
    toCall: (payCase: Awaited<ReturnType<typeof addDraft>>) => ({ second: payCase.firstShortageId, body: { reason: "  Wait  " } }),
    shortage: { exclusionReason: "Wait", dismissReason: null },
  },
  {
    fn: "dismiss_pay_run_shortage",
    net: 55_042,
    bodyField: "reason",
    toCall: (payCase: Awaited<ReturnType<typeof addDraft>>) => ({ second: payCase.secondShortageId, body: { reason: "  Gone  " } }),
    shortage: { exclusionReason: null, dismissReason: "Gone" },
  },
] as const;

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  calls = toPayRunCalls({ db: seeded.db, actorId: ownerId, now: NOW });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each(SAVES)(
  "$fn saves through the rpc, with the ids in capitals and the text trimmed, and answers with the run",
  async ({ fn, net, toCall, shortage }) => {
    const payCase = await addDraft();
    const { second, body } = toCall(payCase);

    const result = await sendRpc({ fn, id: payCase.id.toUpperCase(), second: second?.toUpperCase() ?? null, body });

    const run = payRunDetailSchema.parse(result);
    const reasons = run.lines[0]?.adjustments.map(({ reason }) => reason);
    const marks = await readShortageMarks(seeded.db, fn === "dismiss_pay_run_shortage" ? payCase.secondShortageId : payCase.firstShortageId);
    expect(run).toMatchObject({ id: payCase.id, lines: [{ employeeId: payCase.employeeId, net }] });
    expect(reasons).toEqual(fn === "add_pay_adjustment" ? ["Bonus"] : []);
    expect(marks).toMatchObject(shortage);
  }
);

test.each(SAVES)("$fn refuses each argument left out of the rpc call", async ({ fn, toCall, bodyField }) => {
  const payCase = await addDraft();
  const { second, body } = toCall(payCase);
  const rawArgs = toRawArgs({ fn, id: payCase.id, second, body });
  const names = Object.keys(rawArgs);
  const refusals = [];

  for (const name of names) {
    const rest = Object.fromEntries(Object.entries(rawArgs).filter(([key]) => key !== name));
    refusals.push(await attempt(() => sendRaw(fn, rest)));
  }

  expect(refusals).toEqual(
    names.map((name) =>
      name === "body"
        ? { code: "validation", message: "Some fields are invalid.", details: { field: bodyField } }
        : { code: "validation", message: "The request is invalid." }
    )
  );
});

test.each([
  { fn: "add_pay_adjustment", secondField: "body", bodyField: "body", body: { employeeId: randomUUID(), amount: 1, reason: "x" } },
  { fn: "update_pay_line_days", secondField: "employeeId", bodyField: "daysWorked", body: { daysWorked: 1 } },
  { fn: "exclude_pay_run_shortage", secondField: "shortageId", bodyField: "reason", body: { reason: "x" } },
  { fn: "dismiss_pay_run_shortage", secondField: "shortageId", bodyField: "reason", body: { reason: "x" } },
] as const)("$fn checks the run id, then the second id, then the body, then the run", async ({ fn, secondField, bodyField, body }) => {
  const noId = await attempt(() => sendRpc({ fn, id: null, second: null, body: "bad" }));
  const noSecond = await attempt(() => sendRpc({ fn, id: randomUUID(), second: null, body: "bad" }));
  const badBody = await attempt(() => sendRpc({ fn, id: randomUUID(), second: randomUUID(), body: "bad" }));
  const noRun = await attempt(() => sendRpc({ fn, id: randomUUID(), second: randomUUID(), body }));

  expect([noId, noSecond, badBody, noRun]).toMatchObject([
    { code: "validation", details: { field: "id" } },
    { code: "validation", details: { field: secondField } },
    { code: "validation", details: { field: bodyField } },
    { code: "not_found", message: "Pay run not found." },
  ]);
});

test.each(PAY_RUN_WRITES)("$fn is refused on a finalized run before the employee or shortage is looked at", async ({ send }) => {
  const draft = await addDraft();
  await calls.finalize(draft.id);
  const before = await readPayTables(seeded.db);

  const response = await attempt(() => send({ ...draft, employeeId: randomUUID(), firstShortageId: randomUUID(), secondShortageId: randomUUID() }));

  const after = await readPayTables(seeded.db);
  expect(response).toEqual(FINALIZED);
  expect(after).toEqual(before);
});

test.each(PAY_RUN_WRITES)("$fn waits for a finalize and is then refused", async ({ send }) => {
  const { db } = seeded;
  const draft = await addDraft();
  const held = await holdShortage(draft.firstShortageId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.finalize(draft.id)),
    second: () => attempt(() => send(draft)),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", FINALIZED]);
});

test.each(PAY_RUN_WRITES)("a finalize waits for $fn, and pays what it saved", async ({ send, net }) => {
  const { db } = seeded;
  const draft = await addDraft();
  const held = await holdLine(draft.id, draft.employeeId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => send(draft)),
    second: () => attempt(() => calls.finalize(draft.id)),
  });

  const run = await calls.get(draft.id);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(run).toMatchObject({ status: "finalized", lines: [{ net }] });
});

test.each(PAY_RUN_WRITES)("$fn waits for a recompute and works on the new lines", async ({ send, net }) => {
  const { db } = seeded;
  const draft = await addDraft();
  const newcomer = await addWorkedPayCase(db);
  const held = await holdLine(draft.id, draft.employeeId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.recompute(draft.id)),
    second: () => attempt(() => send({ ...draft, ...newcomer })),
  });

  const line = await readStoredLine(draft.id, newcomer.employeeId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(line.net).toBe(net);
});

test.each(PAY_RUN_WRITES)("of two calls to $fn for two people of one run, the second waits", async ({ send, net }) => {
  const { db } = seeded;
  const first = await addWorkedPayCase(db);
  const second = await addWorkedPayCase(db);
  const { id } = await calls.create(WEEK);
  const held = await holdLine(id, first.employeeId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => send({ ...first, calls, id })),
    second: () => attempt(() => send({ ...second, calls, id })),
  });

  const firstLine = await readStoredLine(id, first.employeeId);
  const secondLine = await readStoredLine(id, second.employeeId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect([firstLine.net, secondLine.net]).toEqual([net, net]);
});

test.each<{
  name: string;
  first: (typeof PAY_RUN_WRITES)[number];
  second: (typeof PAY_RUN_WRITES)[number] | "deduct";
  line: { adjustments: number; days_worked: number; net: number };
}>([
  { name: "two adjustments", first: ADD_PAY_ADJUSTMENT_WRITE, second: "deduct", line: { adjustments: 700, days_worked: 6, net: 55_042 } },
  {
    name: "new days and an adjustment",
    first: UPDATE_PAY_LINE_DAYS_WRITE,
    second: ADD_PAY_ADJUSTMENT_WRITE,
    line: { adjustments: 1300, days_worked: 4, net: 35_628 },
  },
  {
    name: "an adjustment and new days",
    first: ADD_PAY_ADJUSTMENT_WRITE,
    second: UPDATE_PAY_LINE_DAYS_WRITE,
    line: { adjustments: 1300, days_worked: 4, net: 35_628 },
  },
  {
    name: "an exclusion and a dismissal",
    first: EXCLUDE_PAY_RUN_SHORTAGE_WRITE,
    second: DISMISS_PAY_RUN_SHORTAGE_WRITE,
    line: { adjustments: 0, days_worked: 6, net: 58_142 },
  },
])("$name at once both wait for the run and both count", async ({ first, second, line }) => {
  const { db } = seeded;
  const draft = await addDraft();
  const held = await holdTransaction(db);
  await held.selectFrom("pay_runs").select("id").where("id", "=", draft.id).forNoKeyUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => first.send(draft)),
    second: () =>
      attempt(() =>
        second === "deduct" ? calls.addAdjustment(draft.id, { employeeId: draft.employeeId, amount: -600, reason: "Broken cap" }) : second.send(draft)
      ),
  });

  const stored = await readStoredLine(draft.id, draft.employeeId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(stored).toMatchObject(line);
});

test.each(SETTLES)("of two calls to %s one shortage in one run, the second waits and finds it gone", async (settle) => {
  const { db } = seeded;
  const { id, employeeId, firstShortageId } = await addDraft();
  const send = (reason: string) => attempt(() => calls[settle]({ id, shortageId: firstShortageId, body: { reason } }));
  const held = await holdLine(id, employeeId);

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => send("First"), second: () => send("Second") });

  const marks = await readShortageMarks(db, firstShortageId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", NOT_IN_RUN]);
  expect([marks.exclusionReason, marks.dismissReason]).toEqual(settle === "exclude" ? ["First", null] : [null, "First"]);
});

test.each(SETTLES)("%s of one shortage in two drafts waits for the other, then both succeed and the last reason stays", async (settle) => {
  const { db } = seeded;
  const { firstShortageId, weeklyId, monthlyId } = await addTwoDraftPayCase({ db, calls });
  const send = (id: string, reason: string) => attempt(() => calls[settle]({ id, shortageId: firstShortageId, body: { reason } }));
  const held = await holdTransaction(db);
  await held.selectFrom("shortages").select("id").where("id", "=", firstShortageId).forShare().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => send(weeklyId, "First"),
    second: () => send(monthlyId, "Second"),
  });

  const marks = await readShortageMarks(db, firstShortageId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(settle === "exclude" ? marks.exclusionReason : marks.dismissReason).toBe("Second");
});

test.each(SETTLES)("%s waits for a finalize of another run that marks the shortage, then is refused", async (settle) => {
  const { db } = seeded;
  const { id, firstShortageId } = await addDraft();
  const paidRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  const held = await holdTransaction(db);
  await held.updateTable("shortages").set({ deducted_run_id: paidRunId }).where("id", "=", firstShortageId).execute();

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () => attempt(() => calls[settle]({ id, shortageId: firstShortageId, body: { reason: "Late" } })),
  });

  const marks = await readShortageMarks(db, firstShortageId);
  expect(isWaiting).toBe(true);
  expect(response).toEqual({ code: "shortage.already_deducted", message: "This shortage was already deducted." });
  expect(marks).toMatchObject({ excludedRunId: null, dismissedAt: null, deductedRunId: paidRunId });
});

test.each(SETTLES)("%s that waits for the run has not locked the shortage", async (settle) => {
  const { db } = seeded;
  const { id, firstShortageId } = await addDraft();
  const held = await holdTransaction(db);
  await held.selectFrom("pay_runs").select("id").where("id", "=", id).forUpdate().execute();
  const call = startTracked(() => calls[settle]({ id, shortageId: firstShortageId, body: { reason: "Why" } }));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });

  const free = await db.selectFrom("shortages").select("id").where("id", "=", firstShortageId).forUpdate().skipLocked().execute();

  await held.commit().execute();
  await call.result;
  expect(isWaiting).toBe(true);
  expect(free).toEqual([{ id: firstShortageId }]);
});

test.each(SETTLES)("%s waits for the shortage also when the line does not hold it", async (settle) => {
  const { db } = seeded;
  const { id, employeeId } = await addDraft();
  const lateId = await insertShortage({ db, employeeId, cash: 50 });
  const held = await holdShortage(lateId);

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () => attempt(() => calls[settle]({ id, shortageId: lateId, body: { reason: "Why" } })),
  });

  expect(isWaiting).toBe(true);
  expect(response).toEqual(NOT_IN_RUN);
});
