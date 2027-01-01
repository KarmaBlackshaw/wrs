import { DomainError } from "./domainError.ts";

export const referenceNotFound = ({ message, field, index }: { message: string; field: string; index?: number }) =>
  new DomainError({ statusCode: 422, code: "reference.not_found", message, details: index === undefined ? { field } : { field, index } });
