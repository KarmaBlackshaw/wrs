import type { TExpense } from "@wrs/contract/expense";
import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectExpenses } from "./selectExpenses.ts";

type TExpenseRow = Awaited<ReturnType<ReturnType<typeof selectExpenses>["executeTakeFirstOrThrow"]>>;

export const toExpense = ({ firstName, lastName, deletedAt, createdAt, updatedAt, ...expense }: TExpenseRow): TExpense => ({
  ...expense,
  paidByName: toFullName({ firstName, lastName }),
  deletedAt: deletedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
