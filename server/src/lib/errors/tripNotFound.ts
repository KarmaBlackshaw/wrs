import { DomainError } from "./domainError.ts";

export const tripNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Trip not found." });
