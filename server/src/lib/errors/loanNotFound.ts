import { DomainError } from "./domainError.ts";

export const loanNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Loan not found." });
