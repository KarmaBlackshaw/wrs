import type { TCasesByFunction } from "../types.ts";
import { attachmentCases } from "./attachment.ts";
import { employeeCases } from "./employee.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { payPlanCases } from "./payPlan.ts";
import { receiptCases } from "./receipt.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";

export const casesByFunction: TCasesByFunction = {
  ...attachmentCases,
  ...employeeCases,
  ...fileCases,
  ...identityCases,
  ...payPlanCases,
  ...receiptCases,
  ...receiptOptionCases,
  ...roleCases,
  ...settingCases,
};
