import type { TCasesByFunction } from "../types.ts";
import { attachmentCases } from "./attachment.ts";
import { consumableCases } from "./consumable.ts";
import { containerCases } from "./container.ts";
import { containerTypeCases } from "./containerType.ts";
import { customerCases } from "./customer.ts";
import { customerChangeCases } from "./customerChange.ts";
import { employeeCases } from "./employee.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { payPlanCases } from "./payPlan.ts";
import { pricingCases } from "./pricing.ts";
import { productCases } from "./product.ts";
import { receiptCases } from "./receipt.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";
import { stockEntryCases } from "./stockEntry.ts";

export const casesByFunction: TCasesByFunction = {
  ...attachmentCases,
  ...consumableCases,
  ...containerCases,
  ...containerTypeCases,
  ...customerCases,
  ...customerChangeCases,
  ...employeeCases,
  ...fileCases,
  ...identityCases,
  ...payPlanCases,
  ...pricingCases,
  ...productCases,
  ...receiptCases,
  ...receiptOptionCases,
  ...roleCases,
  ...settingCases,
  ...stockEntryCases,
};
