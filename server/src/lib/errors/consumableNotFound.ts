import { DomainError } from "./domainError.ts";

export const consumableNotFound = (id: string | null) =>
  new DomainError({ statusCode: 404, code: "not_found", message: "Consumable not found.", details: { id: id?.toLowerCase() ?? null } });
