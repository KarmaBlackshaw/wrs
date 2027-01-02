import { toSqlText } from "./toSqlText.ts";

export const toContainerTypeStatement = (code: string) =>
  `insert into public.container_types (code, deliverable, deposit_amount) values (${toSqlText(code)}, true, 0)`;
