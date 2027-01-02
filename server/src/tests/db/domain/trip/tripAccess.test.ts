import type { TWorkspace } from "@wrs/contract/auth";
import type { TPermission } from "@wrs/contract/permission";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { clearTrips } from "../../support/clearTrips.ts";
import { countTripRows } from "../../support/countTripRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { keepOnlyPermissions } from "../../support/keepOnlyPermissions.ts";
import { openTripDesk, type TTripUser } from "../../support/openTripDesk.ts";

const ACTORS: { permission: TPermission; user: TTripUser; workspace: TWorkspace; other: TWorkspace }[] = [
  { permission: "trips.view", user: "rider1", workspace: "owner", other: "cashier" },
  { permission: "trips.manage", user: "rider2", workspace: "owner", other: "rider" },
  { permission: "trips.dispatch", user: "washer", workspace: "cashier", other: "owner" },
  { permission: "trips.drive", user: "multi", workspace: "rider", other: "cashier" },
  { permission: "sales.view", user: "cashier", workspace: "owner", other: "rider" },
];

const READ: readonly TPermission[] = ["trips.view", "trips.manage", "trips.dispatch", "trips.drive"];
const DISPATCH: readonly TPermission[] = ["trips.dispatch"];
const CHECK: readonly TPermission[] = ["trips.manage", "trips.dispatch"];

type TFixtures = { openId: string; returningId: string; returnedId: string };

const CALLS: { fn: TPortedRpcName; permissions: readonly TPermission[]; toPayload: (fixtures: TFixtures) => object }[] = [
  { fn: "list_trips", permissions: READ, toPayload: () => ({}) },
  { fn: "get_trip", permissions: READ, toPayload: ({ openId }) => ({ id: openId }) },
  { fn: "list_deliveries", permissions: READ, toPayload: () => ({}) },
  { fn: "load_out_trip", permissions: DISPATCH, toPayload: () => ({ body: { riderId: desk.ids.owner, lines: [{ productId: roundId, loaded: 1 }] } }) },
  {
    fn: "receive_trip",
    permissions: DISPATCH,
    toPayload: ({ returningId }) => ({ id: returningId, body: { lines: [{ productId: roundId, returnedFull: 1, returnedEmpty: 0 }], cashRemitted: 0 } }),
  },
  { fn: "reconcile_trip", permissions: CHECK, toPayload: ({ returnedId }) => ({ id: returnedId }) },
  { fn: "create_shortage", permissions: CHECK, toPayload: ({ returnedId }) => ({ body: { source: "trip", refId: returnedId, cash: 1, containers: 0 } }) },
];

let desk: Awaited<ReturnType<typeof openTripDesk>>;
let roundId: string;
let customerId: string;

beforeAll(async () => {
  desk = await openTripDesk();
  const { db, ids } = desk;
  roundId = await insertPricedProduct({ db, name: "Access round", amount: 3500, containerType: "round" });
  customerId = await insertBuyer({ db });

  for (const { permission, user } of ACTORS) {
    await keepOnlyPermissions({ db, employeeId: ids[user], permissions: [permission] });
  }

  await desk.logIn(...ACTORS.map(({ user }) => user));
});

beforeEach(async () => {
  await clearTrips(desk.db);
  await desk.db.deleteFrom("container_movements").execute();
  await fillStation({ db: desk.db, containerType: "round", full: 5 });
});

afterAll(async () => {
  await desk.close();
});

const newFixtures = async () => {
  const { db, ids } = desk;
  const common = { db, riderId: ids.cashier, lines: [{ productId: roundId, loaded: 2 }] };
  const openId = await insertTrip({ ...common, riderId: ids.multi });
  const returningId = await insertTrip({ ...common, status: "returning" });
  const returnedId = await insertTrip({ ...common, status: "returned" });

  return { openId, returningId, returnedId };
};

describe.each(ACTORS)("a role with only $permission", ({ permission, user, workspace, other }) => {
  test.each(CALLS)("$fn", async ({ fn, permissions, toPayload }) => {
    const fixtures = await newFixtures();
    const payload = toPayload(fixtures);
    const before = await countTripRows(desk.db);

    const elsewhere = await desk.send({ as: user, fn, payload, workspace: other });
    const untouched = await countTripRows(desk.db);
    const response = await desk.send({ as: user, fn, payload, workspace });

    expect(elsewhere.statusCode).toBe(403);
    expect(elsewhere.json()).toEqual({ code: "auth.role_not_held", message: "You don't hold that role." });
    expect(untouched).toEqual(before);

    if (permissions.includes(permission)) {
      expect(response.statusCode).toBe(200);
    } else {
      const after = await countTripRows(desk.db);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ code: "auth.role_forbidden", message: "Your role can't do this." });
      expect(after).toEqual(before);
    }
  });
});

const readVisible = async (user: TTripUser, workspace: TWorkspace) => {
  const { db, ids } = desk;
  const ownId = await insertTrip({ db, riderId: ids.multi });
  const otherId = await insertTrip({ db, riderId: ids.cashier, loadedAt: "2026-03-09T01:00:00.000Z" });
  const ownDelivery = await insertTripDelivery({ db, tripId: ownId, customerId, amount: 1 });
  const otherDelivery = await insertTripDelivery({ db, tripId: otherId, customerId, amount: 1, createdAt: "2026-03-09T02:00:00.000Z" });
  const as = { as: user, workspace };

  const trips = await desk.send({ ...as, fn: "list_trips", payload: { query: { riderId: ids.cashier } } });
  const deliveries = await desk.send({ ...as, fn: "list_deliveries", payload: { query: {} } });
  const own = await desk.send({ ...as, fn: "get_trip", payload: { id: ownId } });
  const other = await desk.send({ ...as, fn: "get_trip", payload: { id: otherId } });
  const otherList = await desk.send({ ...as, fn: "list_deliveries", payload: { query: { tripId: otherId } } });

  const toIds = (items: { id: string }[]) => items.map(({ id }) => id);

  return {
    answered: {
      trips: toIds(trips.json().items),
      deliveries: toIds(deliveries.json().items),
      statuses: [own.statusCode, other.statusCode, otherList.statusCode],
    },
    ownId,
    otherId,
    ownDelivery,
    otherDelivery,
  };
};

test("a person with only trips.drive sees only his own", async () => {
  const { answered, ownId, ownDelivery } = await readVisible("multi", "rider");

  expect(answered).toEqual({ trips: [ownId], deliveries: [ownDelivery], statuses: [200, 403, 403] });
});

test.each(["trips.view", "trips.dispatch"] as const)("a person with trips.drive and %s sees everyone", async (permission) => {
  const { db, ids } = desk;
  const roleId = await db.selectFrom("employees").select("role_id").where("id", "=", ids.multi).executeTakeFirstOrThrow();
  await db.insertInto("role_permissions").values({ role_id: roleId.role_id, permission }).execute();

  onTestFinished(async () => {
    await db.deleteFrom("role_permissions").where("role_id", "=", roleId.role_id).where("permission", "=", permission).execute();
  });

  const { answered, otherId, ownDelivery, otherDelivery } = await readVisible("multi", "rider");

  expect(answered).toEqual({ trips: [otherId], deliveries: [ownDelivery, otherDelivery], statuses: [200, 200, 200] });
});
