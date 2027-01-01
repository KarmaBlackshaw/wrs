import { DomainError } from "./domainError.ts";

export const roleForbidden = () => new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can't do this." });
