import { DomainError } from "./domainError.ts";

export const employeeNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Employee not found." });
