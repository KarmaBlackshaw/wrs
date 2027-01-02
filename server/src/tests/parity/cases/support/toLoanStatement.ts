import type { TLoanMethod, TLoanStatus, TLoanType } from "@wrs/contract/loan";
import { OWNER_ID } from "../../constants/employees.ts";
import { RIDER_ID } from "./employeeIds.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toLoanId } from "./toLoanId.ts";
import { toSqlText } from "./toSqlText.ts";

export type TLoanSetup = {
  n: number;
  employeeId?: string;
  type?: TLoanType;
  principal?: number;
  ratePct?: number;
  method?: TLoanMethod | null;
  termMonths?: number | null;
  status?: TLoanStatus;
  approvedById?: string;
  createdAt?: string;
  releasedAt?: string;
};

const AUTHORIZATION_FILE_ID = "00000000-0000-4000-b520-000000000001";

export const toLoanStatement = ({
  n,
  employeeId = RIDER_ID,
  type = "loan",
  principal = 100_001,
  ratePct = 2,
  method = "flat",
  termMonths = 3,
  status = "requested",
  approvedById = OWNER_ID,
  createdAt = SETUP_TIME,
  releasedAt,
}: TLoanSetup) => {
  const isDecided = status !== "requested";
  const isReleased = status === "released" || status === "paid";
  const releasedTime = releasedAt ?? (isReleased ? SETUP_TIME : undefined);

  return `insert into public.loans
    (id, created_at, updated_at, employee_id, type, principal, rate_pct, method, term_months, status, approved_by, decided_at, decision_reason,
      released_at, authorization_file_id)
    values ('${toLoanId(n)}', '${createdAt}', '${SETUP_TIME}', '${employeeId}', '${type}', ${principal}, ${ratePct}, ${toSqlText(method ?? undefined)},
      ${termMonths ?? "null"}, '${status}', ${isDecided ? `'${approvedById}'` : "null"}, ${isDecided ? `'${SETUP_TIME}'` : "null"},
      ${status === "rejected" ? "'Earlier'" : "null"}, ${toSqlText(releasedTime)}, ${isReleased ? `'${AUTHORIZATION_FILE_ID}'` : "null"})`;
};
