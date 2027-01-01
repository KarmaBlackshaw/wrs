import { DomainError } from "./domainError.ts";

export const purchaseOrderNotFound = (id: string | null) =>
  new DomainError({ statusCode: 404, code: "not_found", message: "Purchase order not found.", details: { id: id?.toLowerCase() ?? null } });
