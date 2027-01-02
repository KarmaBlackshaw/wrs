import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toSqlText } from "./toSqlText.ts";

type TContainerCountSetup = {
  n: number;
  date: string;
  type: string;
  full: number;
  empty: number;
  expectedFull: number;
  expectedEmpty: number;
};

export const toContainerCountStatement = ({ n, date, type, full, empty, expectedFull, expectedEmpty }: TContainerCountSetup) =>
  `insert into public.container_counts (id, created_at, updated_at, date, container_type, "full", empty, expected_full, expected_empty, created_by)
    values ('00000000-0000-4000-a870-${String(n).padStart(12, "0")}', '${SETUP_TIME}', '${SETUP_TIME}', '${date}', ${toSqlText(type)}, ${full}, ${empty},
      ${expectedFull}, ${expectedEmpty}, '${OWNER_ID}')`;
