import { DomainError } from "./domainError.ts";

export const voidAlreadyVoided = () =>
  new DomainError({ statusCode: 409, code: "void.already_voided", message: "This record is already voided or has a pending void." });
