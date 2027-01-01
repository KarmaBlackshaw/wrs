import type { TMovementCreate } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const LAST_ONE = { containerType: "round", qty: 1, isFull: true } as const;
const NONE_LEFT = { code: "validation", details: { field: "qty", available: 0 } };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let ownerCookies: Record<string, string>;

const create = (changes: Partial<TMovementCreate> = {}) => {
  const body: TMovementCreate = { type: "lost", containerType: "round", qty: 1, full: true, reason: "Lost", ...changes };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_movement", payload: { body } });
};

const stockOne = () => insertMovementRow({ db: seeded.db, createdBy: ownerId, type: "purchased", from: "external", to: "station", ...LAST_ONE });

const readStation = async () => {
  const movements = await seeded.db.selectFrom("container_movements").select(["qty", "from_location as from", "to_location as to"]).execute();

  return movements.reduce((held, { qty, from, to }) => held + (to === "station" ? qty : 0) - (from === "station" ? qty : 0), 0);
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("container_movements").execute();
});

afterAll(async () => {
  await seeded.close();
});

test("of two write-offs of the last container only one is saved", async () => {
  const { db } = seeded;
  await stockOne();
  const held = await holdTransaction(db);
  await held.selectFrom("container_types").select("code").where("code", "=", "round").forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => create(), second: () => create() });

  const station = await readStation();
  const refused = responses.find(({ statusCode }) => statusCode !== 200);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 422]);
  expect(refused?.json()).toMatchObject(NONE_LEFT);
  expect(station).toBe(0);
});

test("a write-off waits for a movement that is still open", async () => {
  const { db } = seeded;
  await stockOne();
  const held = await holdTransaction(db);
  await insertMovementRow({ db: held, createdBy: ownerId, type: "lost", from: "station", to: "external", ...LAST_ONE });

  const call = startTracked(() => create());
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  const station = await readStation();
  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject(NONE_LEFT);
  expect(station).toBe(0);
});

test("a purchase above the integer limit saves nothing", async () => {
  const response = await create({ type: "purchased", qty: 2_147_483_648 });

  const movements = await seeded.db.selectFrom("container_movements").select("id").execute();
  expect(response.statusCode).toBe(500);
  expect(response.json()).toMatchObject({ code: "internal" });
  expect(movements).toEqual([]);
});
