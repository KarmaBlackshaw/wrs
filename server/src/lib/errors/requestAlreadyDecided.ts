import { DomainError } from "./domainError.ts";

export const requestAlreadyDecided = (status: string) =>
  new DomainError({ statusCode: 409, code: "approval.not_pending", message: "This request has already been decided.", details: { status } });
