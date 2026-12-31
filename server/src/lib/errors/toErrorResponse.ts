import { DatabaseError } from "pg";
import { clientErrorResponse, type TErrorResponse } from "./clientErrorResponse.ts";
import { DomainError } from "./domainError.ts";
import { toDatabaseErrorResponse } from "./toDatabaseErrorResponse.ts";

const INTERNAL_ERROR: TErrorResponse = { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };

export const toErrorResponse = (error: unknown): TErrorResponse => {
  if (error instanceof DomainError) {
    return { statusCode: error.statusCode, body: error.body };
  }

  if (error instanceof DatabaseError) {
    return toDatabaseErrorResponse(error) ?? INTERNAL_ERROR;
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

  return INTERNAL_ERROR;
};
