import { DomainError } from "./domainError.ts";

export const riderHasCustomer = ({ field, riderId, riderName }: { field: string; riderId: string | null; riderName: string | null }) =>
  new DomainError({
    statusCode: 422,
    code: "reference.not_found",
    message: `${riderName ?? "This rider"} already has this customer.`,
    details: { field, riderId },
  });
