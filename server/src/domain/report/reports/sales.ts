import { PAYMENT_LABEL, SALE_SOURCE_LABEL, SALE_STATUS_LABEL } from "@wrs/contract/labels/sale";
import { isoText } from "../../../lib/dates/isoText.ts";
import { saleVoidStatus } from "../../sale/saleVoidStatus.ts";
import { selectSales } from "../../sale/selectSales.ts";
import { defineReport } from "../defineReport.ts";

export const sales = defineReport({
  columns: {
    date: { label: "Date", format: "datetime" },
    type: { label: "Type", format: "text" },
    customer: { label: "Customer", format: "text" },
    amount: { label: "Amount", format: "money" },
    payment: { label: "Payment", format: "text" },
    status: { label: "Status", format: "text" },
  },
  readRows: async ({ trx }, { startsAt, endsAt }) => {
    const records = await selectSales(trx)
      .select((eb) => [
        isoText(eb.ref("s.createdAt")).as("createdAt"),
        "s.source",
        "s.customerName",
        "s.amount",
        "s.paymentType",
        saleVoidStatus({ id: eb.ref("s.id"), refType: eb.ref("s.voidRefType"), voidedAt: eb.ref("s.voidedAt") }).as("voidStatus"),
      ])
      .where("s.createdAt", ">=", startsAt)
      .where("s.createdAt", "<", endsAt)
      .orderBy("s.createdAt", "desc")
      .orderBy("s.id", "desc")
      .execute();

    return records.map((record) => ({
      date: record.createdAt,
      type: SALE_SOURCE_LABEL[record.source],
      customer: record.customerName ?? "Walk-in customer",
      amount: record.amount,
      payment: PAYMENT_LABEL[record.paymentType],
      status: SALE_STATUS_LABEL[record.voidStatus],
    }));
  },
});
