import { DomainError } from "./domainError.ts";

export const customerNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Customer not found." });
