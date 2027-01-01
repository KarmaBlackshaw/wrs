import { DomainError } from "./domainError.ts";

export const loanOverMax = ({ message, field, max }: { message: string; field: "principal" | "termMonths"; max: number }) =>
  new DomainError({ statusCode: 422, code: "loan.over_max", message, details: { field, max } });
