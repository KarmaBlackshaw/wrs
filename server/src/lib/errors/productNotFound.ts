import { DomainError } from "./domainError.ts";

export const productNotFound = (id: string | null) =>
  new DomainError({ statusCode: 404, code: "not_found", message: "Product not found.", details: { id: id?.toLowerCase() ?? null } });
