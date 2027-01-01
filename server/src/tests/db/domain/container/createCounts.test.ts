import type { TContainerCountBody } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createCounts } from "../../../../domain/container/createCounts.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const MORNING = new Date("2026-06-15T01:00:00.000Z");
const NOON = new Date("2026-06-15T05:00:00.000Z");
const ROUND_LINE = { containerType: "round", full: 5, empty: 3 } as const;
const SLIM_LINE = { containerType: "slim", full: 0, empty: 0 } as const;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;

const count = ({ counts, actorId = cashierId, now = MORNING }: TContainerCountBody & { actorId?: string; now?: Date }) =>
  runHandler({ db: seeded.db, actorId, workspace: "cashier", now, run: (ctx) => createCounts(ctx, { body: { counts } }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("container_movements").execute();
  await seeded.db.deleteFrom("container_counts").execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("a count waits for a movement that is still open and expects it", async () => {
  const { db } = seeded;
  const round = { db, createdBy: ownerId, containerType: "round", isFull: true } as const;
  await insertMovementRow({ ...round, type: "purchased", qty: 5, from: "external", to: "station" });
  const held = await holdTransaction(db);
  await insertMovementRow({ ...round, db: held, type: "lost", qty: 1, from: "station", to: "external" });

  const call = startTracked(() => count({ counts: [ROUND_LINE] }));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const saved = await call.result;

  expect(isWaiting).toBe(true);
  expect(saved).toMatchObject([{ expectedFull: 4, varianceFull: 1 }]);
});

test("locks round before slim", async () => {
  const { db } = seeded;
  const held = await holdTransaction(db);
  await held.selectFrom("container_types").select("code").where("code", "=", "round").forUpdate().execute();

  const call = startTracked(() => count({ counts: [SLIM_LINE, ROUND_LINE] }));
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  const freeTypes = await db.selectFrom("container_types").select("code").where("code", "=", "slim").forUpdate().skipLocked().execute();
  await held.commit().execute();
  const saved = await call.result;

  expect(isWaiting).toBe(true);
  expect(freeTypes).toEqual([{ code: "slim" }]);
  expect(saved.map(({ containerType }) => containerType)).toEqual(["round", "slim"]);
});

test("a repeated count keeps its id and time and takes the new employee", async () => {
  const [first] = await count({ counts: [ROUND_LINE] });

  const repeated = await count({ counts: [{ ...ROUND_LINE, full: 7 }], actorId: ownerId, now: NOON });

  const stored = await seeded.db.selectFrom("container_counts").select("id").execute();
  expect(repeated).toMatchObject([{ id: first?.id, createdAt: MORNING.toISOString(), createdBy: ownerId, full: 7 }]);
  expect(stored).toEqual([{ id: first?.id }]);
});
