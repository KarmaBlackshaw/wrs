import { OWNER_ID } from "../../constants/employees.ts";
import { CASHIER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toWaiverRequestId } from "./toWaiverRequestId.ts";

type TWaiverRequestSetup = {
  n: number;
  customer?: number;
  status?: "pending" | "approved" | "rejected";
  requestedBy?: string;
  createdAt?: string;
};

export const toWaiverRequestStatement = ({ n, customer = 1, status = "pending", requestedBy = CASHIER_ID, createdAt = SETUP_TIME }: TWaiverRequestSetup) => {
  const decision = status === "pending" ? "null, null, null" : `${status === "rejected" ? "'Earlier'" : "null"}, '${OWNER_ID}', '${SETUP_TIME}'`;

  return `insert into public.approval_requests
    (id, created_at, updated_at, kind, customer_id, requested_by, status, decision_reason, decided_by, decided_at)
    values ('${toWaiverRequestId(n)}', '${createdAt}', '${SETUP_TIME}', 'waiver', '${toCustomerId(customer)}', '${requestedBy}', '${status}', ${decision})`;
};
