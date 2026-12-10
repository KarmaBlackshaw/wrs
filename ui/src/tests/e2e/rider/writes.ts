import type { TWriteCapture } from "../support/writes.ts";

const TRIP_ID = "b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8";
const ROUND_REFILL_ID = "00000000-0000-4000-8000-000400000001";
const NAVARRO_ID = "00000000-0000-4000-8000-000300000015";
const HERNANDEZ_ID = "00000000-0000-4000-8000-000300000001";
const MANALO_ID = "00000000-0000-4000-8000-000300000005";
const OCCURRED_AT = "2026-12-10T22:00:00.000Z";

function delivery({
  opId,
  customerId,
  deposit,
}: {
  opId: string;
  customerId: string;
  deposit?: { method: "cash"; lines: { containerType: "round"; qty: number; amount: number }[] };
}) {
  return {
    opId,
    occurredAt: OCCURRED_AT,
    kind: "delivery.create" as const,
    payload: {
      id: opId,
      tripId: TRIP_ID,
      customerId,
      lines: [{ productId: ROUND_REFILL_ID, qty: 1, emptiesCollected: deposit != null ? 0 : 1, unitPrice: 3500 }],
      paymentType: "cash" as const,
      deposit,
    },
  };
}

export const WRITES: TWriteCapture[] = [
  {
    fixture: "sync/push-delivery-applied",
    user: "rider1",
    fn: "push_ops",
    args: { body: { ops: [delivery({ opId: "00000000-0000-4000-8000-00e2e0000001", customerId: NAVARRO_ID })] } },
  },
  {
    fixture: "sync/push-delivery-deposit-applied",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: {
        ops: [
          delivery({
            opId: "00000000-0000-4000-8000-00e2e0000006",
            customerId: NAVARRO_ID,
            deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 20000 }] },
          }),
        ],
      },
    },
  },
  {
    fixture: "sync/push-delivery-duplicate",
    user: "rider1",
    fn: "push_ops",
    args: { body: { ops: [delivery({ opId: "00000000-0000-4000-8000-00e2e0000002", customerId: HERNANDEZ_ID })] } },
  },
  {
    fixture: "sync/push-release-applied",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: {
        ops: [
          {
            opId: "00000000-0000-4000-8000-00e2e0000003",
            occurredAt: OCCURRED_AT,
            kind: "customer.release",
            payload: { customerId: NAVARRO_ID, confirmEarly: false },
          },
        ],
      },
    },
  },
  {
    fixture: "sync/push-trip-end-applied",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: { ops: [{ opId: "00000000-0000-4000-8000-00e2e0000004", occurredAt: OCCURRED_AT, kind: "trip.end", payload: { tripId: TRIP_ID } }] },
    },
  },
  {
    fixture: "sync/push-rejected",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: { ops: [{ opId: "00000000-0000-4000-8000-00e2e0000005", occurredAt: "not-a-date", kind: "trip.end", payload: { tripId: TRIP_ID } }] },
    },
  },
  {
    fixture: "sync/push-customer-create-applied",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: {
        ops: [
          {
            opId: "00000000-0000-4000-8000-00e2e0000008",
            occurredAt: OCCURRED_AT,
            kind: "customer.create",
            payload: {
              id: "00000000-0000-4000-8000-00e2e0000008",
              firstName: "[TEST] Rider",
              lastName: "Added",
              phone: "09990001111",
              address: "1 Test St., Taytay, Rizal",
              deliveryIntervalDays: 7,
            },
          },
        ],
      },
    },
  },
  {
    fixture: "sync/push-payment-applied",
    user: "rider1",
    fn: "push_ops",
    args: {
      body: {
        ops: [
          {
            opId: "00000000-0000-4000-8000-00e2e0000009",
            occurredAt: OCCURRED_AT,
            kind: "payment.create",
            payload: { id: "00000000-0000-4000-8000-00e2e0000009", tripId: TRIP_ID, customerId: MANALO_ID, amount: 7000, method: "cash" },
          },
        ],
      },
    },
  },
];
