import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID } from "../support/employeeIds.ts";
import { toExpenseCategoryStatement } from "../support/toExpenseCategoryStatement.ts";
import { toExpenseStatement } from "../support/toExpenseStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const DATE = "2026-06-10";

const NOTES = ["=1+1", "+63", "-5 off", "@x", "\tx", "\rx", 'say "hi"', "a,b", "l1\nl2", "\nx", '=A,"B"', " =x", "a=b", "Niño ✓", "O'Brien", undefined];

const SETUP = [
  `update public.employees set first_name = 'José', last_name = 'Peña' where id = '${CASHIER_ID}'`,
  toExpenseCategoryStatement({ n: 1, name: "Ice, salt" }),
  ...NOTES.map((note, index) =>
    toExpenseStatement({
      n: index + 1,
      amount: 5,
      date: DATE,
      paidBy: CASHIER_ID,
      note,
      createdAt: new Date(Date.parse("2026-06-01T00:00:00Z") - index * 1000).toISOString(),
    })
  ),
];

export const csvCases: readonly TWrittenCase[] = [
  toReportCase({ name: "quotes, formula guards and letters outside English", slug: "expenses", query: { from: DATE, to: DATE }, setup: SETUP }),
];
