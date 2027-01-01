import { DomainError } from "./domainError.ts";

export const receiptTagNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Tag not found." });
