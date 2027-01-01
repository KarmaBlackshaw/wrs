import { DomainError } from "./domainError.ts";

export const invalidField = (field: string) =>
  new DomainError({ statusCode: 400, code: "validation", message: "Some fields are invalid.", details: { field } });
