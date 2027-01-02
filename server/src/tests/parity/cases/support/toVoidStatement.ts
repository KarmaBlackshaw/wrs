import { CASHIER_ID } from "./employeeIds.ts";
import { toSqlText } from "./toSqlText.ts";
import { toVoidId } from "./toVoidId.ts";

export type TVoidSetup = {
  n: number;
  refType?: "delivery" | "walk_in_sale" | "payment";
  refId: string;
  amount?: number;
  status?: "pending" | "approved" | "rejected";
  requestedBy?: string;
  approvedBy?: string;
  decidedAt?: string;
  decisionReason?: string;
};

const CREATED_AT = "2026-06-15T01:00:00.000Z";

export const toVoidStatement = ({
  n,
  refType = "walk_in_sale",
  refId,
  amount = 60_100,
  status = "pending",
  requestedBy = CASHIER_ID,
  approvedBy,
  decidedAt,
  decisionReason,
}: TVoidSetup) =>
  `insert into public.voids (id, created_at, updated_at, ref_type, ref_id, reason, requested_by, status, approved_by, decided_at, amount, decision_reason)
    values ('${toVoidId(n)}', '${CREATED_AT}', '${CREATED_AT}', '${refType}', '${refId}', 'Rung up twice ${n}', '${requestedBy}', '${status}',
      ${toSqlText(approvedBy)}, ${toSqlText(decidedAt)}, ${amount}, ${toSqlText(decisionReason)})`;
