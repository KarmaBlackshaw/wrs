import type { TCasesByFunction } from "../types.ts";
import { employeeCases } from "./employee.ts";
import { identityCases } from "./identity.ts";
import { payPlanCases } from "./payPlan.ts";
import { receiptOptionCases } from "./receiptOption.ts";
import { roleCases } from "./role.ts";
import { settingCases } from "./setting.ts";

export const casesByFunction: TCasesByFunction = { ...identityCases, ...employeeCases, ...payPlanCases, ...receiptOptionCases, ...roleCases, ...settingCases };
