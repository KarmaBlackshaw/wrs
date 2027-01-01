import { DomainError } from "./domainError.ts";

export const referenceNotFound = ({ message, field }: { message: string; field: string }) =>
  new DomainError({ statusCode: 422, code: "reference.not_found", message, details: { field } });
