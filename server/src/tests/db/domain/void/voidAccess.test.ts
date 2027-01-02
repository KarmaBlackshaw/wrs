import type { TWorkspace } from "@wrs/contract/auth";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openVoidDesk } from "../../support/openVoidDesk.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { voidSnapshot } from "../../support/voidSnapshot.ts";

const ACTORS: { name: string; username: string; held: TWorkspace[]; unheld: TWorkspace; canCreate: boolean; canDecide: boolean }[] = [
  { name: "the owner", username: "owner", held: ["owner", "cashier", "rider"], unheld: "staff", canCreate: true, canDecide: true },
  { name: "a cashier", username: "cashier", held: ["cashier"], unheld: "owner", canCreate: true, canDecide: false },
  { name: "a cashier who also rides", username: "multi", held: ["cashier", "rider"], unheld: "owner", canCreate: true, canDecide: false },
  { name: "a rider", username: "rider1", held: ["rider"], unheld: "cashier", canCreate: false, canDecide: false },
  { name: "a washer", username: "washer", held: ["staff"], unheld: "cashier", canCreate: false, canDecide: false },
  { name: "a person with only sales.manage", username: "rider2", held: ["owner"], unheld: "cashier", canCreate: true, canDecide: true },
  { name: "a person with only sales.counter", username: "helper", held: ["cashier"], unheld: "owner", canCreate: true, canDecide: false },
];

const CASES = ACTORS.flatMap((actor) => actor.held.map((workspace) => ({ ...actor, workspace })));

const REFUSED = { code: "auth.role_forbidden", message: "Your role can't do this." };

let desk: Awaited<ReturnType<typeof openVoidDesk>>;
const cookies = new Map<string, Record<string, string>>();

beforeAll(async () => {
  desk = await openVoidDesk();
  const { app, db } = desk;

  for (const { username, permissions } of [
    { username: "rider2", permissions: ["sales.manage"] as const },
    { username: "helper", permissions: ["sales.counter"] as const },
  ]) {
    const employeeId = await readEmployeeId({ db, username });
    await keepOnlyPermissions({ db, employeeId, permissions });
  }

  for (const { username } of ACTORS) {
    const jar = await logInCookies({ app, username });
    cookies.set(username, jar);
  }
});

beforeEach(async () => {
  await desk.reset();
});

afterAll(async () => {
  await desk.close();
});

const send = async ({ username, workspace, fn, payload }: { username?: string; workspace: TWorkspace; fn: TPortedRpcName; payload: object }) => {
  const response = await desk.app.inject({
    method: "POST",
    url: `/api/rpc/${fn}`,
    payload,
    cookies: username === undefined ? undefined : cookies.get(username),
    headers: { "x-workspace": workspace },
  });

  return response;
};

const readState = async () => {
  const voids = await desk.db.selectFrom("voids").selectAll().orderBy("id").execute();
  const written = await voidSnapshot(desk.db);

  return { voids, written };
};

const newFixtures = async () => {
  const drawerId = await desk.addDrawer();
  const saleId = await desk.addSale({ drawerId, amount: 100 });
  const pendingSaleId = await desk.addSale({ drawerId, amount: desk.limit });
  const pending = await desk.request({ refType: "walk_in_sale", refId: pendingSaleId });

  return { saleId, voidId: pending.id };
};

type TFixtures = Awaited<ReturnType<typeof newFixtures>>;

const CALLS: { fn: TPortedRpcName; isDecision: boolean; toPayload: (fixtures: TFixtures) => object }[] = [
  { fn: "create_void", isDecision: false, toPayload: ({ saleId }) => ({ body: { reason: "Wrong item", refType: "walk_in_sale", refId: saleId } }) },
  { fn: "approve_void", isDecision: true, toPayload: ({ voidId }) => ({ id: voidId }) },
  { fn: "reject_void", isDecision: true, toPayload: ({ voidId }) => ({ id: voidId, body: { reason: "Not a mistake" } }) },
];

describe.each(CASES)("$name in the $workspace workspace", ({ username, workspace, unheld, canCreate, canDecide }) => {
  test.each(CALLS)("$fn", async ({ fn, isDecision, toPayload }) => {
    const fixtures = await newFixtures();
    const payload = toPayload(fixtures);
    const isAllowed = isDecision ? canDecide : canCreate;
    const before = await readState();

    const elsewhere = await send({ username, workspace: unheld, fn, payload });
    const untouched = await readState();
    const response = await send({ username, workspace, fn, payload });
    const after = await readState();

    expect(elsewhere.statusCode).toBe(403);
    expect(elsewhere.json()).toEqual({ code: "auth.role_not_held", message: "You don't hold that role." });
    expect(untouched).toEqual(before);

    if (isAllowed) {
      expect(response.statusCode).toBe(200);
      expect(after.voids).not.toEqual(before.voids);
    } else {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual(REFUSED);
      expect(after).toEqual(before);
    }
  });
});

test.each(CALLS)("$fn without a login is refused", async ({ fn, toPayload }) => {
  const fixtures = await newFixtures();
  const before = await readState();

  const response = await send({ workspace: "owner", fn, payload: toPayload(fixtures) });

  const after = await readState();
  expect(response.statusCode).toBe(401);
  expect(response.json()).toEqual({ code: "unauthorized", message: "Your session has expired. Log in again." });
  expect(after).toEqual(before);
});
