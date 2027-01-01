import { DomainError } from "./domainError.ts";

export const riderNotEligible = ({ field, riderId }: { field: string; riderId: string }) =>
  new DomainError({ statusCode: 422, code: "reference.not_found", message: "The selected rider can't take customers.", details: { field, riderId } });
