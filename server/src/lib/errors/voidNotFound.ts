import { DomainError } from "./domainError.ts";

export const voidNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Void not found." });
