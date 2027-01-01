import { DomainError } from "./domainError.ts";

export const receiptNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Receipt not found." });
