import { DomainError } from "./domainError.ts";

export const notFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Not found." });
