import { DomainError } from "./domainError.ts";

export const customerDuplicatePhone = (customerId: string) =>
  new DomainError({
    statusCode: 409,
    code: "customer.duplicate_phone",
    message: "A customer with this phone number already exists.",
    details: { customerId },
  });
