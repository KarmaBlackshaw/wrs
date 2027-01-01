import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";

type TLabTestSetup = { n: number; type?: string; date?: string; nextDue?: string; createdAt?: string; createdBy?: string };

export const toLabTestStatement = ({
  n,
  type = "Bacteria",
  date = "2026-06-01",
  nextDue = "2026-07-15",
  createdAt = SETUP_TIME,
  createdBy = OWNER_ID,
}: TLabTestSetup) =>
  `insert into public.lab_tests (id, created_at, updated_at, type, date, result, file_id, next_due, created_by)
    values ('00000000-0000-4000-a870-${String(n).padStart(12, "0")}', '${createdAt}', '${SETUP_TIME}', '${type}', '${date}', 'Result ${n}',
      '00000000-0000-4000-a880-000000000001', '${nextDue}', '${createdBy}')`;
