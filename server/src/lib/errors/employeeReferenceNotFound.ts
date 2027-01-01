import { DomainError } from "./domainError.ts";

export const employeeReferenceNotFound = () =>
  new DomainError({ statusCode: 422, code: "reference.not_found", message: "Employee not found.", details: { field: "employeeId" } });
