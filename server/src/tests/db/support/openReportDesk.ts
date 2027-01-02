import type { TDailyReportQuery } from "@wrs/contract/dailyReport";
import { BUILTIN_ROLE_IDS } from "./builtinRoleIds.ts";
import { clearReportRows } from "./clearReportRows.ts";
import { insertCustomer } from "./insertCustomer.ts";
import { insertEmployee } from "./insertEmployee.ts";
import { insertExpenseCategory } from "./insertExpenseCategory.ts";
import { openSeededDb } from "./openSeededDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";
import { runRpc } from "./runRpc.ts";
import { toReportId } from "./toReportId.ts";

const NOW = new Date("2026-06-15T04:00:00.000Z");

const IDS = { cora: toReportId(1), ben: toReportId(2), rico: toReportId(3), customer: toReportId(4), category: toReportId(5) };

export type TReportDesk = Awaited<ReturnType<typeof openReportDesk>>;

export const openReportDesk = async () => {
  const { db } = await openSeededDb();
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await insertEmployee({ db, id: IDS.cora, roleId: BUILTIN_ROLE_IDS.cashier, firstName: "Cora", lastName: "Reyes" });
  await insertEmployee({ db, id: IDS.ben, roleId: BUILTIN_ROLE_IDS.cashier, firstName: "Ben", lastName: "Uy" });
  await insertEmployee({ db, id: IDS.rico, roleId: BUILTIN_ROLE_IDS.rider, firstName: "Rico", lastName: "Santos" });
  await insertCustomer({ db, id: IDS.customer, riderId: IDS.cora });
  await insertExpenseCategory({ db, id: IDS.category, name: "Daily report category" });
  await clearReportRows(db);

  const readSales = (query: TDailyReportQuery) => runRpc({ db, fn: "get_daily_sales_report", rawArgs: { query }, actorId: ownerId, now: NOW });
  const readClosing = (query: TDailyReportQuery) => runRpc({ db, fn: "get_daily_closing_report", rawArgs: { query }, actorId: ownerId, now: NOW });

  return { db, ids: { owner: ownerId, ...IDS }, readSales, readClosing };
};
