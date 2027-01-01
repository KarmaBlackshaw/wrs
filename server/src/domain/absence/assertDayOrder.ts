import { DomainError } from "../../lib/errors/domainError.ts";

export const assertDayOrder = ({ from, to }: { from: string; to: string }) => {
  if (from > to) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "The absence must end on or after its first day.", details: { field: "to" } });
  }
};
