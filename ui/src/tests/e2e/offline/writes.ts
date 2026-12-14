import type { TWriteCapture } from "../support/writes.ts";

const OCCURRED_AT = "2026-12-11T01:00:00.000Z";

function createSupplier({ opId, name }: { opId: string; name: string }) {
  return {
    opId,
    occurredAt: OCCURRED_AT,
    kind: "rpc.call" as const,
    payload: {
      fn: "create_supplier",
      args: { body: { name, contactName: null, phone: null, email: null, terms: null, active: true } },
      workspace: "owner" as const,
    },
  };
}

export const WRITES: TWriteCapture[] = [
  {
    fixture: "sync/push-rpc-supplier-applied",
    user: "owner",
    fn: "push_ops",
    args: { body: { ops: [createSupplier({ opId: "00000000-0000-4000-8000-00e2e0000101", name: "[TEST] e2e offline supplier" })] } },
  },
  {
    fixture: "sync/push-rpc-supplier-duplicate",
    user: "owner",
    fn: "push_ops",
    args: { body: { ops: [createSupplier({ opId: "00000000-0000-4000-8000-00e2e0000102", name: "AquaPack Trading" })] } },
  },
];
