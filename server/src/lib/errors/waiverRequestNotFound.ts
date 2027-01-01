import { DomainError } from "./domainError.ts";

export const waiverRequestNotFound = () => new DomainError({ statusCode: 404, code: "not_found", message: "Waiver request not found." });
