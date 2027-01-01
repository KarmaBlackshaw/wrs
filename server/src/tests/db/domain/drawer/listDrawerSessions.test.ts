import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let cookies: Record<string, string>;

const listSessions = async (query: object = {}) => {
  const response = await postRpc({ app: seeded.app, cookies, fn: "list_drawer_sessions", payload: { query: { ...query, cashierId } } });

  return response.json<{ items: { id: string; expectedCash: number }[]; total: number }>();
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "washer" });
  cookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("drawer_sessions").where("cashier_id", "=", cashierId).execute();
});

afterAll(async () => {
  await seeded.close();
});

test("a closed session shows its stored expected cash and the others are summed", async () => {
  const { db } = seeded;
  const stored = randomUUID();
  const open = randomUUID();
  const unstored = randomUUID();

  await insertDrawerSession({
    db,
    id: stored,
    cashierId,
    openingCash: 10,
    openedAt: "2026-06-01T00:00:00Z",
    closedAt: "2026-06-01T01:00:00Z",
    expectedCash: 999,
  });

  await insertDrawerSession({ db, id: unstored, cashierId, openingCash: 30, openedAt: "2026-06-02T00:00:00Z", closedAt: "2026-06-02T01:00:00Z" });
  await insertDrawerSession({ db, id: open, cashierId, openingCash: 20, openedAt: "2026-06-03T00:00:00Z", expectedCash: 555 });

  const { items } = await listSessions();

  expect(items.map(({ id, expectedCash }) => [id, expectedCash])).toEqual([
    [open, 20],
    [unstored, 30],
    [stored, 999],
  ]);
});

test("days are Manila days", async () => {
  const { db } = seeded;
  const before = randomUUID();
  const after = randomUUID();
  await insertDrawerSession({ db, id: before, cashierId, openedAt: "2026-06-15T15:59:59.999Z" });
  await insertDrawerSession({ db, id: after, cashierId, openedAt: "2026-06-15T16:00:00.000Z" });

  const first = await listSessions({ from: "2026-06-15", to: "2026-06-15" });
  const second = await listSessions({ from: "2026-06-16", to: "2026-06-16" });

  expect(first.items.map(({ id }) => id)).toEqual([before]);
  expect(second.items.map(({ id }) => id)).toEqual([after]);
});

test("sessions opened at one instant are ordered by id, newest first", async () => {
  const ids = [2, 4, 1, 3].map((n) => `00000000-0000-4000-b100-0000000001${String(n).padStart(2, "0")}`);

  for (const id of ids) {
    await insertDrawerSession({ db: seeded.db, id, cashierId });
  }

  const firstPage = await listSessions({ pageSize: 3 });
  const lastPage = await listSessions({ page: 2, pageSize: 3 });

  expect([...firstPage.items, ...lastPage.items].map(({ id }) => id)).toEqual(ids.toSorted().toReversed());
  expect(lastPage.total).toBe(4);
});
