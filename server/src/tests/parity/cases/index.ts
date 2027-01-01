import type { TCasesByFunction } from "../types.ts";
import { attachmentCases } from "./attachment.ts";
import { employeeCases } from "./employee.ts";
import { fileCases } from "./file.ts";
import { identityCases } from "./identity.ts";
import { roleCases } from "./role.ts";

export const casesByFunction: TCasesByFunction = { ...identityCases, ...employeeCases, ...roleCases, ...attachmentCases, ...fileCases };
