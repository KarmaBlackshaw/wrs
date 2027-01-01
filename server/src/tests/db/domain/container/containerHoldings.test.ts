import type { TContainerTypeCode, TLocationKind, TMovementType } from "@wrs/contract/container";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { containerHoldings } from "../../../../domain/container/containerHoldings.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

type TMovement = {
  type: TMovementType;
  containerType: TContainerTypeCode;
  qty: number;
  isFull: boolean;
  from: TLocationKind;
  to: TLocationKind;
  riderId?: string;
  customerId?: string;
  createdAt?: string;
};

type TBalance = { locationKind: TLocationKind; locationId: string | null; containerType: string; full: number; empty: number };

const FIRST_CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000901";
const SECOND_CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000902";
const MOMENT = "2026-03-01T00:00:00.000Z";

const ROUTES: { type: TMovementType; from: TLocationKind; to: TLocationKind }[] = [
  { type: "purchased", from: "external", to: "station" },
  { type: "to_rider", from: "station", to: "rider" },
  { type: "to_customer", from: "rider", to: "customer" },
  { type: "collected", from: "customer", to: "rider" },
  { type: "returned", from: "rider", to: "station" },
  { type: "damaged", from: "station", to: "external" },
  { type: "lost", from: "rider", to: "external" },
  { type: "retired", from: "customer", to: "external" },
  { type: "filled", from: "station", to: "station" },
];

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let riderIds: string[];

const insert = (movement: TMovement) => insertMovementRow({ db: seeded.db, createdBy: ownerId, ...movement });

const toBalanceKey = ({ locationKind, locationId, containerType }: Pick<TBalance, "locationKind" | "locationId" | "containerType">) =>
  `${locationKind} ${locationId ?? "-"} ${containerType}`;

const readBalances = async (asOf?: string) => {
  const moment = asOf ? sql<Date>`${asOf}::timestamptz` : undefined;

  const balances = await seeded.db
    .selectFrom(containerHoldings(moment).as("h"))
    .select(["h.locationKind", "h.locationId", "h.containerType", "h.full", "h.empty"])
    .execute();

  return Object.fromEntries(balances.map((balance) => [toBalanceKey(balance), [balance.full, balance.empty]]));
};

const toEveryMovement = () =>
  [FIRST_CUSTOMER_ID, SECOND_CUSTOMER_ID].flatMap((customerId, holder) =>
    (["round", "slim"] as const).flatMap((containerType) => {
      const weight = (holder === 0 ? 1 : 100) * (containerType === "round" ? 1 : 10);

      return ROUTES.flatMap(({ type, from, to }, index) => {
        const isFull = type !== "collected";

        const ids = {
          riderId: from === "rider" || to === "rider" ? riderIds[holder] : undefined,
          customerId: from === "customer" || to === "customer" ? customerId : undefined,
        };
        const forward = { type, containerType, qty: (index + 1) * weight, isFull, from, to, ...ids };

        if (type === "filled") {
          return [forward];
        }

        return [forward, { ...forward, qty: weight, from: to, to: from }];
      });
    })
  );

const toExpectedBalances = (movements: readonly TMovement[]) => {
  const expected: Record<string, [number, number]> = {};

  const add = ({ kind, movement, isFull, qty }: { kind: TLocationKind; movement: TMovement; isFull: boolean; qty: number }) => {
    const holders: Partial<Record<TLocationKind, string>> = { rider: movement.riderId, customer: movement.customerId };
    const key = toBalanceKey({ locationKind: kind, locationId: holders[kind] ?? null, containerType: movement.containerType });
    const [full, empty] = expected[key] ?? [0, 0];
    expected[key] = isFull ? [full + qty, empty] : [full, empty + qty];
  };

  for (const movement of movements) {
    add({ kind: movement.to, movement, isFull: movement.isFull, qty: movement.qty });
    add({ kind: movement.from, movement, isFull: movement.type !== "filled" && movement.isFull, qty: -movement.qty });
  }

  return expected;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  const firstRiderId = await readEmployeeId({ db, username: "rider1" });
  const secondRiderId = await readEmployeeId({ db, username: "rider2" });
  riderIds = [firstRiderId, secondRiderId];

  await insertCustomer({ db, id: FIRST_CUSTOMER_ID });
  await insertCustomer({ db, id: SECOND_CUSTOMER_ID });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("container_movements").execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("every balance is the sum of its movements", async () => {
  const movements = toEveryMovement();

  for (const movement of movements) {
    await insert(movement);
  }

  const balances = await readBalances();

  expect(balances).toEqual(toExpectedBalances(movements));

  expect(balances).toMatchObject({
    [`rider ${riderIds[0]} round`]: [-11, 3],
    [`rider ${riderIds[0]} slim`]: [-110, 30],
    [`rider ${riderIds[1]} round`]: [-1100, 300],
    "station - round": [707, -909],
    "station - slim": [7070, -9090],
  });
});

test("all holders together always come to zero", async () => {
  for (const movement of toEveryMovement()) {
    await insert(movement);
  }

  const balances = await readBalances();

  const totals = Object.entries(balances).reduce<Record<string, number>>((sums, [key, [full = 0, empty = 0]]) => {
    const containerType = key.slice(key.lastIndexOf(" ") + 1);
    sums[containerType] = (sums[containerType] ?? 0) + full + empty;

    return sums;
  }, {});

  expect(totals).toEqual({ round: 0, slim: 0 });
});

test("a filled movement turns empty into full", async () => {
  await insert({ type: "purchased", containerType: "round", qty: 3, isFull: false, from: "external", to: "station" });
  await insert({ type: "filled", containerType: "round", qty: 2, isFull: true, from: "station", to: "station" });

  const balances = await readBalances();

  expect(balances["station - round"]).toEqual([2, 1]);
});

test("a moment leaves out later movements", async () => {
  const purchase = { type: "purchased", containerType: "round", isFull: true, from: "external", to: "station" } as const;
  await insert({ ...purchase, qty: 1, createdAt: MOMENT });
  await insert({ ...purchase, qty: 2, createdAt: "2026-03-01T00:00:00.001Z" });

  const before = await readBalances("2026-02-28T23:59:59.999Z");
  const at = await readBalances(MOMENT);

  expect(before).toEqual({});
  expect(at).toEqual({ "station - round": [1, 0], "external - round": [-1, 0] });
});
