import type { TCasesByFunction } from "../types.ts";
import { containerTypeCases } from "./containerType.ts";
import { employeeCases } from "./employee.ts";
import { identityCases } from "./identity.ts";
import { payPlanCases } from "./payPlan.ts";
import { productCases } from "./product.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";

export const casesByFunction: TCasesByFunction = {
  ...identityCases,
  ...containerTypeCases,
  ...employeeCases,
  ...payPlanCases,
  ...productCases,
  ...receiptOptionCases,
  ...roleCases,
  ...settingCases,
};
