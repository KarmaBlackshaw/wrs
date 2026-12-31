import { DomainError } from "./domainError.ts";

export const sessionExpired = () => new DomainError({ statusCode: 401, code: "unauthorized", message: "Your session has expired. Log in again." });
