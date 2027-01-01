import { DomainError } from "./domainError.ts";

export const invalidLine = ({ index, message = "Some fields are invalid." }: { index: number; message?: string }) =>
  new DomainError({ statusCode: 400, code: "validation", message, details: { field: "lines", index } });
