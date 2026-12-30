import { clientErrorResponse, type TErrorResponse } from "./clientErrorResponse.ts";
import { DomainError } from "./domainError.ts";

export const toErrorResponse = (error: unknown): TErrorResponse => {
  if (error instanceof DomainError) {
    return { statusCode: error.statusCode, body: error.body };
  }

  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("FST_") &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return clientErrorResponse(error.statusCode);
  }

  return { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };
};
