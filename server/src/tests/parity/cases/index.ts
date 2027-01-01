import type { TCasesByFunction } from "../types.ts";
import { attachmentCases } from "./attachment.ts";
import { containerTypeCases } from "./containerType.ts";
import { employeeCases } from "./employee.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { payPlanCases } from "./payPlan.ts";
import { productCases } from "./product.ts";
import { receiptCases } from "./receipt.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";

export const casesByFunction: TCasesByFunction = {
  ...attachmentCases,
  ...containerTypeCases,
  ...employeeCases,
  ...fileCases,
  ...identityCases,
  ...payPlanCases,
  ...productCases,
  ...receiptCases,
  ...receiptOptionCases,
  ...roleCases,
  ...settingCases,
};
