import type { TLoanListQuery } from "@wrs/contract/loan";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listLoans } from "../../../../domain/loan/listLoans.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026401";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026402";
const OLDEST_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026409";
const CREATED_AT = "2026-06-02T00:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const list = async (query: TLoanListQuery) => {
  const page = await runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => listLoans(ctx, { query }) });

  return { total: page.total, ids: page.items.map(({ id }) => id) };
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await db.deleteFrom("installments").execute();
  await db.deleteFrom("loans").execute();
  await insertLoan({ db, id: LOW_ID, employeeId: ownerId, createdAt: CREATED_AT });
  await insertLoan({ db, id: HIGH_ID, employeeId: ownerId, createdAt: CREATED_AT, status: "rejected" });
  await insertLoan({ db, id: OLDEST_ID, employeeId: ownerId, createdAt: "2026-06-01T00:00:00Z" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the newest loan is first, then the higher id, also across pages", async () => {
  const all = await list({});
  const first = await list({ page: 1, pageSize: 1 });
  const second = await list({ page: 2, pageSize: 1 });

  expect(all).toEqual({ total: 3, ids: [HIGH_ID, LOW_ID, OLDEST_ID] });

  expect([first, second]).toEqual([
    { total: 3, ids: [HIGH_ID] },
    { total: 3, ids: [LOW_ID] },
  ]);
});

test("the status filters the loans and the total, and the search text filters nothing", async () => {
  const requested = await list({ status: "requested" });
  const searched = await list({ q: "nobody" });

  expect(requested).toEqual({ total: 2, ids: [LOW_ID, OLDEST_ID] });
  expect(searched.total).toBe(3);
});
