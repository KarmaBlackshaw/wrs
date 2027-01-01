import { DomainError } from "./domainError.ts";

export const customerNotFound = (id: string | null) =>
  new DomainError({ statusCode: 404, code: "not_found", message: "Customer not found.", details: { id: id?.toLowerCase() ?? null } });
