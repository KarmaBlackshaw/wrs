import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toAbsenceId } from "./toAbsenceId.ts";

type TAbsenceSetup = { n: number; employeeId: string; from: string; to: string };

export const toAbsenceStatement = ({ n, employeeId, from, to }: TAbsenceSetup) =>
  `insert into public.absences (id, created_at, updated_at, employee_id, "from", "to", created_by)
    values ('${toAbsenceId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${employeeId}', '${from}', '${to}', '${OWNER_ID}')`;
