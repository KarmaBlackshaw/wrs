import type { TCasesByFunction } from "../types.ts";
import { attachmentCases } from "./attachment.ts";
import { consumableCases } from "./consumable.ts";
import { containerCases } from "./container.ts";
import { containerTypeCases } from "./containerType.ts";
import { customerCases } from "./customer.ts";
import { customerAssignmentCases } from "./customerAssignment.ts";
import { customerChangeCases } from "./customerChange.ts";
import { employeeCases } from "./employee.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { labTestCases } from "./labTest.ts";
import { maintenanceCases } from "./maintenance.ts";
import { meterReadingCases } from "./meterReading.ts";
import { payPlanCases } from "./payPlan.ts";
import { pricingCases } from "./pricing.ts";
import { productCases } from "./product.ts";
import { receiptCases } from "./receipt.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";
import { stockEntryCases } from "./stockEntry.ts";
import { waiverRequestCases } from "./waiverRequest.ts";
import { waterReadingCases } from "./waterReading.ts";

export const casesByFunction: TCasesByFunction = {
  ...attachmentCases,
  ...consumableCases,
  ...containerCases,
  ...containerTypeCases,
  ...customerCases,
  ...customerAssignmentCases,
  ...customerChangeCases,
  ...employeeCases,
  ...fileCases,
  ...identityCases,
  ...labTestCases,
  ...maintenanceCases,
  ...meterReadingCases,
  ...payPlanCases,
  ...pricingCases,
  ...productCases,
  ...receiptCases,
  ...receiptOptionCases,
  ...roleCases,
  ...settingCases,
  ...stockEntryCases,
  ...waiverRequestCases,
  ...waterReadingCases,
};
