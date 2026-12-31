import { DomainError } from "./domainError.ts";

export const roleNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Role not found." });
