import { DomainError } from "./domainError.ts";

export const customerReferenceNotFound = ({ message, field, customerId }: { message: string; field: string; customerId: string }) =>
  new DomainError({ statusCode: 422, code: "reference.not_found", message, details: { field, customerId } });
