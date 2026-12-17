import type { TWriteCapture } from "../support/writes.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const CAP = "00000000-0000-4000-8000-000500000001";

const FUEL = "00000000-0000-4000-8000-000800000004";

const CONSUMABLES_CATEGORY = "00000000-0000-4000-8000-000800000001";

const ROGELIO = "00000000-0000-4000-8000-000300000014";

const CORAZON = "00000000-0000-4000-8000-000100000007";

const MARIO = "00000000-0000-4000-8000-000100000003";

const RETURNING_TRIP = "c5d12325-bebc-4937-8cee-f27eccc315ba";

const RETURNED_TRIP = "cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

export const WRITES: TWriteCapture[] = [
  { fixture: "drawer/open-ok-multi", user: "multi", fn: "open_drawer", args: { body: { openingCash: 50000 } } },
  { fixture: "drawer/open-exists-cashier", user: "cashier", fn: "open_drawer", args: { body: { openingCash: 50000 } } },
  { fixture: "drawer/close-ok-cashier", user: "cashier", fn: "close_drawer", args: { body: { countedCash: 335600 } } },
  { fixture: "drawer/close-not-open-multi", user: "multi", fn: "close_drawer", args: { body: { countedCash: 0 } } },
  { fixture: "expenses/create-cashier", user: "cashier", fn: "create_expense", args: { body: { categoryId: FUEL, amount: 15000, note: "Delivery fuel" } } },
  {
    fixture: "expenses/create-restock-cashier",
    user: "cashier",
    fn: "create_expense",
    args: { body: { categoryId: CONSUMABLES_CATEGORY, amount: 20000, consumableId: CAP, qty: 100 } },
  },
  {
    fixture: "sales/create-cash-cashier",
    user: "cashier",
    fn: "create_walk_in_sale",
    args: { body: { lines: [{ productId: ROUND_REFILL, qty: 2, borrowed: 0, returned: 0 }], paymentType: "cash" } },
  },
  {
    fixture: "sales/create-drawer-closed-multi",
    user: "multi",
    fn: "create_walk_in_sale",
    args: { body: { lines: [{ productId: ROUND_REFILL, qty: 2, borrowed: 0, returned: 0 }], paymentType: "cash" } },
  },
  { fixture: "payments/create-cashier", user: "cashier", fn: "create_payment", args: { body: { customerId: ROGELIO, amount: 10000, method: "cash" } } },
  {
    fixture: "payments/create-drawer-closed-multi",
    user: "multi",
    fn: "create_payment",
    args: { body: { customerId: ROGELIO, amount: 10000, method: "cash" } },
  },
  {
    fixture: "containers/return-quote-over-held-cashier",
    user: "cashier",
    fn: "quote_container_return",
    args: { body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 9 }] } },
  },
  {
    fixture: "containers/return-commit-cashier",
    user: "cashier",
    fn: "commit_container_return",
    args: { body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 1 }] } },
  },
  {
    fixture: "containers/return-commit-drawer-closed-multi",
    user: "multi",
    fn: "commit_container_return",
    args: { body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 1 }] } },
  },
  {
    fixture: "containers/counts-create-cashier",
    user: "cashier",
    fn: "create_counts",
    args: {
      body: {
        counts: [
          { containerType: "round", full: 5, empty: 126 },
          { containerType: "slim", full: 0, empty: 80 },
        ],
      },
    },
  },
  { fixture: "stock/restock-cashier", user: "cashier", fn: "create_stock_entry", args: { body: { kind: "restock", consumableId: CAP, qty: 50 } } },
  {
    fixture: "stock/stock-take-cashier",
    user: "cashier",
    fn: "create_stock_entry",
    args: { body: { kind: "stock_take", consumableId: CAP, counted: 1800, reason: "Monthly count" } },
  },
  {
    fixture: "trips/load-out-cashier",
    user: "cashier",
    fn: "load_out_trip",
    args: { body: { riderId: CORAZON, lines: [{ productId: ROUND_REFILL, loaded: 5 }] } },
  },
  {
    fixture: "trips/load-out-open-exists-cashier",
    user: "cashier",
    fn: "load_out_trip",
    args: { body: { riderId: MARIO, lines: [{ productId: ROUND_REFILL, loaded: 5 }] } },
  },
  {
    fixture: "trips/receive-cashier",
    user: "cashier",
    fn: "receive_trip",
    args: { id: RETURNING_TRIP, body: { lines: [{ productId: ROUND_REFILL, returnedFull: 6, returnedEmpty: 11 }], cashRemitted: 14000 } },
  },
  {
    fixture: "trips/receive-drawer-closed-multi",
    user: "multi",
    fn: "receive_trip",
    args: { id: RETURNING_TRIP, body: { lines: [{ productId: ROUND_REFILL, returnedFull: 6, returnedEmpty: 11 }], cashRemitted: 14000 } },
  },
  { fixture: "trips/reconcile-cashier", user: "cashier", fn: "reconcile_trip", args: { id: RETURNED_TRIP } },
];
