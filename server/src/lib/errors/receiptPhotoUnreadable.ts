import { DomainError } from "./domainError.ts";

export const receiptPhotoUnreadable = () => new DomainError({ statusCode: 404, code: "not_found", message: "The receipt photo could not be read." });
