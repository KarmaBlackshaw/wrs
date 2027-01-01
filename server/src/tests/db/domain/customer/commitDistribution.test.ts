import type { TDistributeCommit, TOwnershipEvent } from "@wrs/contract/customer";
import { afterAll, beforeAll, expect, test } from "vitest";
import { commitDistribution } from "../../../../domain/customer/commitDistribution.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let rider1Id: string;
let rider2Id: string;
let helperId: string;

const commit = (assignments: TDistributeCommit["assignments"]) =>
  runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => commitDistribution(ctx, { body: { assignments } }) });

const readRiderId = async (id: string) => {
  const { riderId } = await seeded.db.selectFrom("customers").select("rider_id as riderId").where("id", "=", id).executeTakeFirstOrThrow();

  return riderId;
};

const readEvents = async (customerId: string) => {
  const rows = await seeded.db
    .selectFrom("customer_ownerships")
    .select(["event", "rider_id as riderId", "by_employee_id as byId"])
    .where("customer_id", "=", customerId)
    .execute();

  return rows.toSorted((a, b) => `${a.event} ${a.riderId}`.localeCompare(`${b.event} ${b.riderId}`));
};

const toEvent = (event: TOwnershipEvent, riderId: string) => ({ event, riderId, byId: ownerId });

const holdRows = async (ids: string[]) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("customers").select("id").where("id", "in", ids).forKeyShare().execute();

  return held;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  rider1Id = await readEmployeeId({ db: seeded.db, username: "rider1" });
  rider2Id = await readEmployeeId({ db: seeded.db, username: "rider2" });
  helperId = await readEmployeeId({ db: seeded.db, username: "helper" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("one refused assignment saves nothing", async () => {
  const freeId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002101";
  const takenId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002102";
  await insertCustomer({ db: seeded.db, id: freeId });
  await insertCustomer({ db: seeded.db, id: takenId, riderId: rider1Id });

  const call = commit([
    { customerId: freeId, riderId: rider1Id },
    { customerId: takenId, riderId: rider1Id },
  ]);

  await expect(call).rejects.toMatchObject({
    statusCode: 422,
    body: { message: "Mario Cruz already has this customer.", details: { field: "assignments", riderId: rider1Id } },
  });

  const riderId = await readRiderId(freeId);
  const events = await readEvents(freeId);
  expect(riderId).toBeNull();
  expect(events).toEqual([]);
});

test("a customer listed twice is compared with the rider they had before", async () => {
  const freeId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002103";
  const takenId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002104";
  await insertCustomer({ db: seeded.db, id: freeId });
  await insertCustomer({ db: seeded.db, id: takenId, riderId: rider1Id });

  await commit([
    { customerId: freeId, riderId: rider1Id },
    { customerId: freeId, riderId: rider2Id },
  ]);

  const backAgain = commit([
    { customerId: takenId, riderId: rider2Id },
    { customerId: takenId, riderId: rider1Id },
  ]);

  await expect(backAgain).rejects.toMatchObject({ statusCode: 422, body: { details: { field: "assignments", riderId: rider1Id } } });
  const riderId = await readRiderId(freeId);
  const events = await readEvents(freeId);
  expect(riderId).toBe(rider2Id);
  expect(events).toEqual([toEvent("assigned", rider1Id), toEvent("assigned", rider2Id)]);
});

test("customers are locked in id order, not in list order", async () => {
  const { db } = seeded;
  const lowId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002105";
  const highId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002106";
  await insertCustomer({ db, id: highId });
  await insertCustomer({ db, id: lowId });
  const held = await holdRows([highId]);

  const call = startTracked(() =>
    commit([
      { customerId: highId, riderId: rider1Id },
      { customerId: lowId, riderId: rider1Id },
    ])
  );
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  const unlocked = await db.selectFrom("customers").select("id").where("id", "=", lowId).forUpdate().skipLocked().execute();
  await held.commit().execute();
  await call.result;

  expect(isWaiting).toBe(true);
  expect(unlocked).toEqual([]);
});

test("two lists in opposite order that start while a customer is held both finish", async () => {
  const { db } = seeded;
  const lowId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002107";
  const highId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002108";
  await insertCustomer({ db, id: lowId });
  await insertCustomer({ db, id: highId });
  const held = await holdRows([lowId, highId]);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      commit([
        { customerId: lowId, riderId: rider1Id },
        { customerId: highId, riderId: rider1Id },
      ]),
    second: () =>
      commit([
        { customerId: highId, riderId: rider2Id },
        { customerId: lowId, riderId: rider2Id },
      ]),
  });

  const lowEvents = await readEvents(lowId);
  const highEvents = await readEvents(highId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual([null, null]);

  const moved = [toEvent("assigned", rider1Id), toEvent("reassigned", rider2Id)];
  expect([lowEvents, highEvents]).toEqual([moved, moved]);
});

test("a distribution that waits for a release records assigned", async () => {
  const { db } = seeded;
  const id = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002109";
  await insertCustomer({ db, id, riderId: rider1Id });
  const held = await holdTransaction(db);
  await held.updateTable("customers").set({ rider_id: null }).where("id", "=", id).execute();

  const call = startTracked(() => commit([{ customerId: id, riderId: rider2Id }]));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  await call.result;

  const events = await readEvents(id);
  expect(isWaiting).toBe(true);
  expect(events).toEqual([toEvent("assigned", rider2Id)]);
});

test("each customer gets the rider paired with it, and nothing else changes", async () => {
  const { db } = seeded;
  const takenId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002111";
  const freeId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002112";
  const otherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002113";
  await insertCustomer({ db, id: takenId, riderId: rider1Id });
  await insertCustomer({ db, id: freeId, status: "pending" });
  await insertCustomer({ db, id: otherId, riderId: rider1Id });
  const readRows = () => db.selectFrom("customers").selectAll().where("id", "in", [takenId, freeId, otherId]).orderBy("id").execute();
  const before = await readRows();
  const held = await holdRows([otherId]);

  const call = startTracked(() =>
    commit([
      { customerId: freeId, riderId: rider1Id },
      { customerId: takenId, riderId: rider2Id },
      { customerId: freeId, riderId: rider1Id },
    ])
  );
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  await call.result;

  const after = await readRows();
  const freeEvents = await readEvents(freeId);
  const takenEvents = await readEvents(takenId);
  const toKept = ({ rider_id: _riderId, updated_at: _updatedAt, ...kept }: (typeof after)[number]) => kept;
  expect(isWaiting).toBe(false);
  expect(after.map(({ rider_id }) => rider_id)).toEqual([rider2Id, rider1Id, rider1Id]);
  expect(after.map(toKept)).toEqual(before.map(toKept));
  expect(after[2]).toEqual(before[2]);
  expect(freeEvents).toEqual([toEvent("assigned", rider1Id), toEvent("assigned", rider1Id)]);
  expect(takenEvents).toEqual([toEvent("reassigned", rider2Id)]);
});

test("refusals name the field and keep the order rider, customer, same rider, with ids in any case", async () => {
  const riderId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef2114";
  const takenId = "7a1e0c52-0b0d-4c1e-9d3a-5fabcdef2115";
  const firstUnknownId = "7a1e0c52-0b0d-4c1e-9d3a-5fffffff2116";
  const lowerUnknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000002117";
  await insertEmployee({ db: seeded.db, id: riderId, roleId: BUILTIN_ROLE_IDS.rider });
  await insertCustomer({ db: seeded.db, id: takenId, riderId });
  const toRefusal = (details: Record<string, string>) => ({ statusCode: 422, body: { details: { field: "assignments", ...details } } });

  const sameRider = commit([{ customerId: takenId.toUpperCase(), riderId: riderId.toUpperCase() }]);
  await expect(sameRider).rejects.toMatchObject(toRefusal({ riderId }));

  const unknownCustomer = commit([
    { customerId: takenId, riderId },
    { customerId: firstUnknownId, riderId },
    { customerId: lowerUnknownId, riderId },
  ]);
  await expect(unknownCustomer).rejects.toMatchObject(toRefusal({ customerId: firstUnknownId }));
  const badRider = commit([{ customerId: firstUnknownId, riderId: helperId }]);
  await expect(badRider).rejects.toMatchObject(toRefusal({ riderId: helperId }));
  const asker = commit([{ customerId: takenId, riderId: ownerId }]);
  await expect(asker).rejects.toMatchObject(toRefusal({ riderId: ownerId }));
});
