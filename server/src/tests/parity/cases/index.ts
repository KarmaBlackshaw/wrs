import type { TCasesByFunction } from "../types.ts";
import { employeeCases } from "./employee.ts";
import { identityCases } from "./identity.ts";
import { roleCases } from "./role.ts";

export const casesByFunction: TCasesByFunction = { ...identityCases, ...employeeCases, ...roleCases };
