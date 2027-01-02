import type { z } from "zod";
import { absenceRpc } from "./absence.ts";
import { attachmentRpc } from "./attachment.ts";
import { consumableRpc } from "./consumable.ts";
import { containerRpc } from "./container.ts";
import { containerReturnRpc } from "./containerReturn.ts";
import { containerTypeRpc } from "./containerType.ts";
import { customerRpc } from "./customer.ts";
import { dailyReportRpc } from "./dailyReport.ts";
import { deliveryRpc } from "./delivery.ts";
import { depositRpc } from "./deposit.ts";
import { drawerRpc } from "./drawer.ts";
import { employeeRpc } from "./employee.ts";
import { expenseRpc } from "./expense.ts";
import { fileRpc } from "./file.ts";
import { identityRpc } from "./identity.ts";
import type { TRpcName } from "./kinds.ts";
import { labTestRpc } from "./labTest.ts";
import { loanRpc } from "./loan.ts";
import { maintenanceRpc } from "./maintenance.ts";
import { meRpc } from "./me.ts";
import { meterReadingRpc } from "./meterReading.ts";
import { paymentRpc } from "./payment.ts";
import { payPlanRpc } from "./payPlan.ts";
import { payRunRpc } from "./payRun.ts";
import { pricingRpc } from "./pricing.ts";
import { productRpc } from "./product.ts";
import { purchaseOrderRpc } from "./purchaseOrder.ts";
import { receiptRpc } from "./receipt.ts";
import { receiptOptionRpc } from "./receiptOption.ts";
import { receivableRpc } from "./receivable.ts";
import { reportRpc } from "./report.ts";
import { roleRpc } from "./role.ts";
import { saleRpc } from "./sale.ts";
import { settingRpc } from "./setting.ts";
import { shortageRpc } from "./shortage.ts";
import { stockEntryRpc } from "./stockEntry.ts";
import { supplierRpc } from "./supplier.ts";
import { tripRpc } from "./trip.ts";
import { waiverRequestRpc } from "./waiverRequest.ts";
import { walkInSaleRpc } from "./walkInSale.ts";
import { waterReadingRpc } from "./waterReading.ts";

export const rpcContract = {
  ...absenceRpc,
  ...attachmentRpc,
  ...consumableRpc,
  ...containerRpc,
  ...containerReturnRpc,
  ...containerTypeRpc,
  ...customerRpc,
  ...dailyReportRpc,
  ...deliveryRpc,
  ...depositRpc,
  ...drawerRpc,
  ...employeeRpc,
  ...expenseRpc,
  ...fileRpc,
  ...identityRpc,
  ...labTestRpc,
  ...loanRpc,
  ...maintenanceRpc,
  ...meRpc,
  ...meterReadingRpc,
  ...paymentRpc,
  ...payPlanRpc,
  ...payRunRpc,
  ...pricingRpc,
  ...productRpc,
  ...purchaseOrderRpc,
  ...receiptRpc,
  ...receiptOptionRpc,
  ...receivableRpc,
  ...reportRpc,
  ...roleRpc,
  ...saleRpc,
  ...settingRpc,
  ...shortageRpc,
  ...stockEntryRpc,
  ...supplierRpc,
  ...tripRpc,
  ...waiverRequestRpc,
  ...walkInSaleRpc,
  ...waterReadingRpc,
} satisfies Partial<Record<TRpcName, { args: z.ZodType; result: z.ZodType }>>;

export type TPortedRpcName = keyof typeof rpcContract;
export type TRpcInput<N extends TPortedRpcName> = z.input<(typeof rpcContract)[N]["args"]>;
export type TRpcResult<N extends TPortedRpcName> = z.output<(typeof rpcContract)[N]["result"]>;
