import type { TLabTestListQuery } from "@wrs/contract/water";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { listLabTests } from "../../../../domain/labTest/listLabTests.ts";
import { insertFile } from "../../support/insertFile.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const FILE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000441";
const OLDER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000445";
const LOWER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000442";
const HIGHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000443";
const CREATED_LATER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000441";

const TESTS = [
  { id: OLDER_ID, date: "2026-05-31", created_at: "2026-06-05T00:00:00Z" },
  { id: LOWER_ID, date: "2026-06-01", created_at: "2026-06-02T00:00:00Z" },
  { id: HIGHER_ID, date: "2026-06-01", created_at: "2026-06-02T00:00:00Z" },
  { id: CREATED_LATER_ID, date: "2026-06-01", created_at: "2026-06-03T00:00:00Z" },
];

let db: Awaited<ReturnType<typeof openSeededDb>>["db"];
let ownerId: string;

const addTests = async (tests: { id: string; date: string; created_at: string; type?: string }[]) => {
  await db
    .insertInto("lab_tests")
    .values(tests.map((row) => ({ type: "Bacteria", ...row, result: "Passed", file_id: FILE_ID, next_due: "2026-07-15", created_by: ownerId })))
    .execute();
};

const list = (query: TLabTestListQuery) =>
  runHandler({ db, actorId: ownerId, now: new Date("2026-06-15T04:00:00.000Z"), run: (ctx) => listLabTests(ctx, { query }) });

beforeAll(async () => {
  ({ db } = await openSeededDb());
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertFile({ db, id: FILE_ID, uploadedBy: ownerId });
});

beforeEach(async () => {
  await db.deleteFrom("lab_tests").execute();
});

afterAll(async () => {
  await db.destroy();
});

test("tests sort by date, creation and id across pages, and only the first of a type has a status", async () => {
  await addTests(TESTS);

  const first = await list({ page: 1, pageSize: 2 });
  const second = await list({ page: 2, pageSize: 2 });

  expect(first).toMatchObject({
    total: 4,
    items: [
      { id: CREATED_LATER_ID, dueStatus: "not_due" },
      { id: HIGHER_ID, dueStatus: null },
    ],
  });

  expect(second).toMatchObject({
    total: 4,
    items: [
      { id: LOWER_ID, dueStatus: null },
      { id: OLDER_ID, dueStatus: null },
    ],
  });
});

test("each type has its own latest test with a status", async () => {
  await addTests([
    { id: LOWER_ID, date: "2026-06-01", created_at: "2026-06-02T00:00:00Z" },
    { id: HIGHER_ID, type: "Minerals", date: "2026-05-01", created_at: "2026-05-02T00:00:00Z" },
  ]);

  const page = await list({});

  expect(page).toMatchObject({
    items: [
      { id: LOWER_ID, dueStatus: "not_due" },
      { id: HIGHER_ID, dueStatus: "not_due" },
    ],
  });
});
