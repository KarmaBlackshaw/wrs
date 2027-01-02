import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDrawerSessionId } from "./support/toDrawerSessionId.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toSqlText } from "./support/toSqlText.ts";
import { toTripId } from "./support/toTripId.ts";

type TDepositSetup = {
  n: number;
  at?: string;
  customer?: number;
  containerType?: string;
  qty?: number;
  amount?: number;
  kind?: "collected" | "refunded" | "forfeited" | "waived";
  method?: "cash" | "e_wallet";
  trip?: number;
  session?: number;
  refType?: string;
  by?: string;
};

const NOW = "2026-06-15T04:00:00.000Z";
const SAME_TIME = "2026-06-05T00:00:00.000Z";
const UPDATED_AT = "2026-06-14T01:02:03.456Z";
const MAX_INT = 2_147_483_647;

const toDepositId = (n: number) => `00000000-0000-4000-b130-${String(n).padStart(12, "0")}`;
const toRefId = (n: number) => `00000000-0000-4000-b140-${String(n).padStart(12, "0")}`;

const toDepositStatement = ({
  n,
  at = SAME_TIME,
  customer = 1,
  containerType = "slim",
  qty = 1,
  amount = 15_000,
  kind = "collected",
  method,
  trip,
  session,
  refType,
  by = OWNER_ID,
}: TDepositSetup) =>
  `insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by, method, trip_id,
      drawer_session_id, ref_type, ref_id)
    values ('${toDepositId(n)}', '${at}', '${UPDATED_AT}', '${toCustomerId(customer)}', '${containerType}', ${qty}, ${amount}, '${kind}', '${by}',
      ${toSqlText(method)}, ${toSqlText(trip === undefined ? undefined : toTripId(trip))},
      ${toSqlText(session === undefined ? undefined : toDrawerSessionId(session))}, ${toSqlText(refType)},
      ${toSqlText(refType === undefined ? undefined : toRefId(n))})`;

const SHELF = [
  "delete from public.deposit_entries",
  toCustomerStatement({ n: 1, firstName: "  ana  maria ", lastName: " de la  Cruz " }),
  toCustomerStatement({ n: 2, firstName: "Ñora", lastName: "Zed" }),
  toCustomerStatement({ n: 3, status: "pending" }),
];

const LISTED = [
  toDepositStatement({ n: 1, at: "2026-06-01T00:00:00.000Z", method: "cash", session: 1, refType: "walk_in_sale", by: CASHIER_ID }),
  toDepositStatement({
    n: 2,
    at: "2026-06-02T00:00:00.000Z",
    customer: 2,
    containerType: "round",
    method: "e_wallet",
    trip: 1,
    refType: "delivery",
    by: RIDER_ID,
  }),
  toDepositStatement({ n: 3, at: "2026-06-03T00:00:00.000Z", kind: "refunded", method: "cash", session: 2, refType: "container_return", by: CASHIER_ID }),
  toDepositStatement({ n: 4, at: "2026-06-04T00:00:00.000Z", customer: 2, kind: "refunded", method: "e_wallet", amount: MAX_INT }),
  toDepositStatement({ n: 5, at: "2026-06-05T00:00:00.000Z", kind: "forfeited", qty: 3, trip: 2, session: 3 }),
  toDepositStatement({ n: 6, at: "2026-06-06T00:00:00.000Z", customer: 2, kind: "waived", amount: 0, refType: "waiver_request" }),
  toDepositStatement({ n: 7, at: "2026-06-07T00:00:00.000Z", containerType: "jug", method: "cash" }),
];

const TIED = [2, 4, 1, 3].map((n) => toDepositStatement({ n, amount: n }));

const TWENTY_SEVEN = Array.from({ length: 27 }, (_, index) =>
  toDepositStatement({ n: index + 1, at: `2026-05-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`, amount: index + 1 })
);

const AS_HOLDER = { actorId: WASHER_ID, workspace: "owner" };

const toListCase = (name: string, query: TJson, setup: readonly string[] = LISTED, actor = AS_OWNER): TWrittenCase => ({
  name,
  args: { query },
  setup: [...SHELF, ...setup],
  now: NOW,
  ...actor,
});

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...SHELF, ...LISTED], now: NOW })),
  toListCase("every kind and method, newest first", {}),
  toListCase("no deposits", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("one customer", { customerId: toCustomerId(1) }),
  toListCase("another customer", { customerId: toCustomerId(2) }),
  toListCase("the second page of one customer", { customerId: toCustomerId(1), page: 2, pageSize: 3 }),
  toListCase("a customer without deposits", { customerId: toCustomerId(3) }),
  toListCase("an unknown customer", { customerId: toCustomerId(999) }),
  toListCase("an empty customer id", { customerId: "" }),
  toListCase("a null customer id", { customerId: null }),
  toListCase("a customer id in capitals", { customerId: toCustomerId(1).toUpperCase() }),
  toListCase("a customer id that is not an id", { customerId: "ana" }),
  toListCase("a number as customer id", { customerId: 5 }),
  toListCase("deposits of one instant", {}, TIED),
  toListCase("the first page of deposits of one instant", { pageSize: 3 }, TIED),
  toListCase("the second page of deposits of one instant", { page: 2, pageSize: 3 }, TIED),
  toListCase("more deposits than a page", {}, TWENTY_SEVEN),
  toListCase("the second page", { page: 2 }, TWENTY_SEVEN),
  toListCase("a page past the end", { page: 3 }, TWENTY_SEVEN),
  toListCase("a bad page and pageSize", { page: 0, pageSize: 0 }),
  toListCase("a bad pageSize and q", { pageSize: 0, q: "a".repeat(101) }),
  toListCase("a bad q and customer id", { q: "a".repeat(101), customerId: "ana" }),
  toListCase("an employee with only receivables.view", {}, [...LISTED, ...toHolderStatements(["receivables.view"])], AS_HOLDER),
  toListCase("an employee with only sales.view", {}, [...LISTED, ...toHolderStatements(["sales.view"])], AS_HOLDER),
  toListCase("an employee without the permission and a bad query", { page: 0 }, toHolderStatements(["sales.view"]), AS_HOLDER),
];

export const depositCases: TCasesByFunction = {
  list_deposits: {
    ...rpcContract.list_deposits,
    cases: LIST_CASES,
    races: [],
  },
};
