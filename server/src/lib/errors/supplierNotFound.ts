import { DomainError } from "./domainError.ts";

export const supplierNotFound = (id: string | null) =>
  new DomainError({ statusCode: 404, code: "not_found", message: "Supplier not found.", details: { id: id?.toLowerCase() ?? null } });
