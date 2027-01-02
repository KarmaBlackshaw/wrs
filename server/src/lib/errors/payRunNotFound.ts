import { DomainError } from "./domainError.ts";

export const payRunNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Pay run not found." });
