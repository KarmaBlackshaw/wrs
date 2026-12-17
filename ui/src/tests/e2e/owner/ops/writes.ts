import type { TWriteCapture } from "../../support/writes.ts";

const PENDING_CUSTOMER = "cea12c0f-527e-4e97-8c48-68b26ada25bc";
const PENDING_VOID = "7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e";
const DECIDED_VOID = "cf1e1da5-84ca-4894-8ade-626e7a3be973";
const CUSTOMER = "00000000-0000-4000-8000-000300000015";

export const WRITES: TWriteCapture[] = [
  { fixture: "approvals/approve-customer", user: "owner", fn: "approve_customer", args: { id: PENDING_CUSTOMER } },
  { fixture: "approvals/reject-void", user: "owner", fn: "reject_void", args: { id: PENDING_VOID, body: { reason: "Sale was correct" } } },
  { fixture: "approvals/approve-void-not-pending", user: "owner", fn: "approve_void", args: { id: DECIDED_VOID } },
  {
    fixture: "customers/create",
    user: "owner",
    fn: "create_customer",
    args: { body: { firstName: "Test", lastName: "Customer", phone: "09175550101", address: "1 Test St., Taytay, Rizal" } },
  },
  {
    fixture: "customers/create-duplicate-phone",
    user: "owner",
    fn: "create_customer",
    args: { body: { firstName: "Test", lastName: "Customer", phone: "09170000015", address: "1 Test St., Taytay, Rizal" } },
  },
  { fixture: "customers/waive-deposit", user: "owner", fn: "set_customer_deposit_waiver", args: { id: CUSTOMER, body: { waived: true } } },
  { fixture: "customers/set-credit", user: "owner", fn: "set_customer_credit", args: { id: CUSTOMER, body: { enabled: true, limitOverride: 100000 } } },
  {
    fixture: "containers/create-movement",
    user: "owner",
    fn: "create_movement",
    args: { body: { type: "damaged", containerType: "round", qty: 1, full: false, reason: "Cracked handle" } },
  },
  { fixture: "customers/detail-not-found", user: "owner", fn: "get_customer", args: { id: "00000000-0000-4000-8000-00000000dead" } },
];
