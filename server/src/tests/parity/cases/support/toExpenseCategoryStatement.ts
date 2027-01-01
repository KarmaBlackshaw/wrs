import { SETUP_TIME } from "./setupTime.ts";
import { toExpenseCategoryId } from "./toExpenseCategoryId.ts";
import { toSqlText } from "./toSqlText.ts";

type TExpenseCategorySetup = { n: number; name?: string; isActive?: boolean };

export const toExpenseCategoryStatement = ({ n, name = `Category ${n}`, isActive = true }: TExpenseCategorySetup) =>
  `insert into public.expense_categories (id, created_at, updated_at, name, active)
    values ('${toExpenseCategoryId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', ${toSqlText(name)}, ${isActive})`;
