import { DomainError } from "./domainError.ts";

export const overBalance = ({ message, ...details }: { message: string; customerId: string; amount: number; creditBalance: number }) =>
  new DomainError({ statusCode: 422, code: "payment.over_balance", message, details });
