import { DomainError } from "./domainError.ts";

export const reportNotFound = (slug: string | null) => new DomainError({ statusCode: 404, code: "not_found", message: "Report not found.", details: { slug } });
