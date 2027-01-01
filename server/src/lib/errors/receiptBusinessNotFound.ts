import { DomainError } from "./domainError.ts";

export const receiptBusinessNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Business not found." });
