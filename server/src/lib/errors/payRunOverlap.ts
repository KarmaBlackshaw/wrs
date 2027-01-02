import { DomainError } from "./domainError.ts";

export const payRunOverlap = ({ message, runId }: { message: string; runId: string }) =>
  new DomainError({ statusCode: 409, code: "payroll.overlap", message, details: { runId } });
