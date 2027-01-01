import type { TLabTestBody } from "@wrs/contract/water";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createLabTest } from "../../../../domain/labTest/createLabTest.ts";
import { insertFile } from "../../support/insertFile.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000431";
const UNKNOWN_FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000432";
const NOW = new Date("2026-06-15T04:00:00.000Z");

let db: Awaited<ReturnType<typeof openSeededDb>>["db"];
let ownerId: string;

const addReminderDays = async (days: number, effectiveFrom = "2026-01-01T00:00:00Z") => {
  await db
    .insertInto("settings")
    .values({ key: "labTest.reminderDays", value: JSON.stringify(days), effective_from: effectiveFrom })
    .execute();
};

const save = (changes: Partial<TLabTestBody>, now = NOW) => {
  const body = { type: "Bacteria", date: "2026-06-15", result: "Passed", fileId: FILE_ID, nextDue: "2026-07-15", ...changes };

  return runHandler({ db, actorId: ownerId, now, run: (ctx) => createLabTest(ctx, { body }) });
};

beforeAll(async () => {
  ({ db } = await openSeededDb());
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertFile({ db, id: FILE_ID, uploadedBy: ownerId });
});

beforeEach(async () => {
  await db.deleteFrom("lab_tests").execute();
  await db.deleteFrom("settings").where("key", "=", "labTest.reminderDays").execute();
});

afterAll(async () => {
  await db.destroy();
});

test.each([
  { nextDue: "2026-06-14", dueStatus: "overdue" },
  { nextDue: "2026-06-15", dueStatus: "due" },
  { nextDue: "2026-06-22", dueStatus: "due" },
  { nextDue: "2026-06-23", dueStatus: "not_due" },
])("with 7 reminder days, next due $nextDue is $dueStatus", async ({ nextDue, dueStatus }) => {
  await addReminderDays(7);

  const labTest = await save({ nextDue });

  expect(labTest.dueStatus).toBe(dueStatus);
});

test.each([
  { nextDue: "2026-06-15", dueStatus: "due" },
  { nextDue: "2026-06-16", dueStatus: "not_due" },
])("without reminder days, next due $nextDue is $dueStatus", async ({ nextDue, dueStatus }) => {
  const labTest = await save({ nextDue });

  expect(labTest.dueStatus).toBe(dueStatus);
});

test("a future-dated test is not the latest of its type", async () => {
  await save({ date: "2026-06-16" });

  const current = await save({ date: "2026-06-14" });

  expect(current.dueStatus).toBe("not_due");
});

test("the due status counts from the Manila day", async () => {
  const labTest = await save({ date: "2026-06-01", nextDue: "2026-06-15" }, new Date("2026-06-15T16:00:00.000Z"));

  expect(labTest.dueStatus).toBe("overdue");
});

test("the reminder days are the ones in force now, not older or later ones", async () => {
  await addReminderDays(30);
  await addReminderDays(1, "2026-06-01T00:00:00Z");
  await addReminderDays(30, "2026-06-16T00:00:00Z");

  const labTest = await save({ nextDue: "2026-06-25" });

  expect(labTest.dueStatus).toBe("not_due");
});

test("an unknown file is refused and nothing is saved", async () => {
  await expect(save({ fileId: UNKNOWN_FILE_ID })).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "Referenced record not found.", details: { field: "fileId" } },
  });

  const saved = await db.selectFrom("lab_tests").select("id").execute();

  expect(saved).toEqual([]);
});
