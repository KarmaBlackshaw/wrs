import type { THoldingListQuery } from "@wrs/contract/container";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listHoldings } from "../../../../domain/container/listHoldings.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000911";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;

const list = ({ actorId, workspace, query = {} }: { actorId: string; workspace: string; query?: THoldingListQuery }) =>
  runHandler({ db: seeded.db, actorId, workspace, run: (ctx) => listHoldings(ctx, { query }) });

const listAsCashier = (query?: THoldingListQuery) => list({ actorId: cashierId, workspace: "cashier", query });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  const riderId = await readEmployeeId({ db, username: "rider1" });

  await db.deleteFrom("container_movements").execute();
  await insertCustomer({ db, id: CUSTOMER_ID });

  const round = { db, createdBy: ownerId, containerType: "round", isFull: true } as const;
  await insertMovementRow({ ...round, type: "purchased", qty: 5, from: "external", to: "station" });
  await insertMovementRow({ ...round, type: "to_rider", qty: 2, from: "station", to: "rider", riderId });
  await insertMovementRow({ ...round, type: "to_customer", qty: 1, from: "station", to: "customer", customerId: CUSTOMER_ID });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("without inventory.view only station holdings can be read", async () => {
  const station = await listAsCashier({ locationKind: "station" });

  expect(station.items).toMatchObject([{ locationKind: "station", containerType: "round", full: 2, empty: 0 }]);

  for (const query of [{ locationKind: "rider" }, { locationKind: "customer" }, { locationKind: "external" }, {}] as const) {
    await expect(listAsCashier(query)).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden" } });
  }
});

test("a missing kind sorts by its text", async () => {
  const { items } = await list({ actorId: ownerId, workspace: "owner" });

  expect(items.map(({ locationKind }) => locationKind)).toEqual(["customer", "rider", "station"]);
});

test("one type at the end of a Manila day", async () => {
  const slim = { db: seeded.db, createdBy: ownerId, containerType: "slim", isFull: true, type: "purchased", from: "external", to: "station" } as const;
  await insertMovementRow({ ...slim, qty: 100, createdAt: "2026-01-01T04:00:00.000Z" });
  await insertMovementRow({ ...slim, qty: 10, createdAt: "2026-01-02T15:59:59.999Z" });
  await insertMovementRow({ ...slim, qty: 1, createdAt: "2026-01-02T16:00:00.000Z" });

  const { items } = await list({ actorId: ownerId, workspace: "owner", query: { locationKind: "station", containerType: "slim", at: "2026-01-02" } });

  expect(items).toMatchObject([{ locationKind: "station", containerType: "slim", full: 110, empty: 0 }]);
});
