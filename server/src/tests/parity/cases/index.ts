import type { TCasesByFunction } from "../types.ts";
import { absenceCases } from "./absence.ts";
import { attachmentCases } from "./attachment.ts";
import { consumableCases } from "./consumable.ts";
import { containerCases } from "./container.ts";
import { containerReturnCases } from "./containerReturn.ts";
import { containerTypeCases } from "./containerType.ts";
import { creditAgingCases } from "./creditAging.ts";
import { customerCases } from "./customer.ts";
import { customerAssignmentCases } from "./customerAssignment.ts";
import { customerChangeCases } from "./customerChange.ts";
import { dailyReportCases } from "./dailyReport.ts";
import { deliveryCases } from "./delivery.ts";
import { depositCases } from "./deposit.ts";
import { drawerCases } from "./drawer.ts";
import { employeeCases } from "./employee.ts";
import { expenseCases } from "./expense.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { labTestCases } from "./labTest.ts";
import { loanCases } from "./loan.ts";
import { maintenanceCases } from "./maintenance.ts";
import { meCases } from "./me.ts";
import { meterReadingCases } from "./meterReading.ts";
import { payAdjustmentCases } from "./payAdjustment.ts";
import { paymentCases } from "./payment.ts";
import { payPlanCases } from "./payPlan.ts";
import { payRunCases } from "./payRun.ts";
import { pricingCases } from "./pricing.ts";
import { productCases } from "./product.ts";
import { purchaseOrderCases } from "./purchaseOrder.ts";
import { purchaseOrderStatusCases } from "./purchaseOrderStatus.ts";
import { purchaseReceivingCases } from "./purchaseReceiving.ts";
import { receiptCases } from "./receipt.ts";
import { receivableCases } from "./receivable.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { reportCases } from "./report.ts";
import { roleCases } from "./role.ts";
import { saleCases } from "./sale.ts";
import { settingCases } from "./setting.ts";
import { shortageCases } from "./shortage.ts";
import { stockEntryCases } from "./stockEntry.ts";
import { supplierCases } from "./supplier.ts";
import { tripCases } from "./trip.ts";
import { tripLifecycleCases } from "./tripLifecycle.ts";
import { waiverRequestCases } from "./waiverRequest.ts";
import { walkInSaleCases } from "./walkInSale.ts";
import { waterReadingCases } from "./waterReading.ts";

export const casesByFunction: TCasesByFunction = {
  ...absenceCases,
  ...attachmentCases,
  ...consumableCases,
  ...containerCases,
  ...containerReturnCases,
  ...containerTypeCases,
  ...creditAgingCases,
  ...customerCases,
  ...customerAssignmentCases,
  ...customerChangeCases,
  ...dailyReportCases,
  ...deliveryCases,
  ...depositCases,
  ...drawerCases,
  ...employeeCases,
  ...expenseCases,
  ...fileCases,
  ...identityCases,
  ...labTestCases,
  ...loanCases,
  ...maintenanceCases,
  ...meCases,
  ...meterReadingCases,
  ...payAdjustmentCases,
  ...paymentCases,
  ...payPlanCases,
  ...payRunCases,
  ...pricingCases,
  ...productCases,
  ...purchaseOrderCases,
  ...purchaseOrderStatusCases,
  ...purchaseReceivingCases,
  ...receiptCases,
  ...receivableCases,
  ...receiptOptionCases,
  ...reportCases,
  ...roleCases,
  ...saleCases,
  ...settingCases,
  ...shortageCases,
  ...stockEntryCases,
  ...supplierCases,
  ...tripCases,
  ...tripLifecycleCases,
  ...waiverRequestCases,
  ...walkInSaleCases,
  ...waterReadingCases,
};
