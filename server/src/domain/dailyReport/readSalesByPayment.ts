import type { TDailySalesByPayment } from "@wrs/contract/dailyReport";
import type { TPaymentType } from "@wrs/contract/sale";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectSoldTotals } from "./selectSoldTotals.ts";
import type { TReportDay } from "./toReportDay.ts";

const PAYMENT_TYPES: TPaymentType[] = ["cash", "e_wallet", "credit"];

export const readSalesByPayment = async (trx: Transaction<TDatabase>, day: TReportDay): Promise<TDailySalesByPayment[]> => {
  const sold = await selectSoldTotals(trx, day).select("f.paymentType").groupBy("f.paymentType").execute();

  return PAYMENT_TYPES.map((paymentType) => {
    const { transactions, amount } = sold.find((row) => row.paymentType === paymentType) ?? { transactions: 0, amount: 0 };

    return { paymentType, transactions, amount };
  });
};
