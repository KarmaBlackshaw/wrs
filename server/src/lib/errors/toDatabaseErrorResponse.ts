import type { TErrorEnvelope } from "@wrs/contract/common";
import type { DatabaseError } from "pg";
import { clientErrorResponse, type TErrorResponse } from "./clientErrorResponse.ts";

const DUPLICATE_RECORD: TErrorEnvelope = { code: "conflict", message: "This record already exists." };

const DUPLICATE_KEYS: Partial<Record<string, TErrorEnvelope>> = {
  employees_username_unique: { code: "employee.duplicate_username", message: "An employee with this username already exists." },
  expense_categories_name_unique: { code: "expense_category.duplicate_name", message: "An expense category with this name already exists." },
  receipt_businesses_name_unique: { code: "receipt.duplicate_name", message: "A business with this name already exists." },
  receipt_categories_name_unique: { code: "receipt.duplicate_name", message: "A category with this name already exists." },
  receipt_tags_name_unique: { code: "receipt.duplicate_name", message: "A tag with this name already exists." },
  roles_name_unique: { code: "role.duplicate_name", message: "A role with this name already exists.", details: { field: "name" } },
  suppliers_name_unique: { code: "supplier.duplicate_name", message: "A supplier with this name already exists.", details: { field: "name" } },
};

const INVALID_REQUEST_STATES = new Set(["22P02", "22023", "23514", "23502", "22001", "22007", "22008", "22021"]);

const BUSY_STATES = new Set(["55P03", "40P01", "40001", "57P01", "57P02", "57P03", "53300"]);

export const toDatabaseErrorResponse = (error: DatabaseError): TErrorResponse | undefined => {
  const state = error.code ?? "";

  if (state === "23505") {
    return { statusCode: 409, body: DUPLICATE_KEYS[error.constraint ?? ""] ?? DUPLICATE_RECORD };
  }

  if (state === "23503") {
    return { statusCode: 422, body: { code: "reference.not_found", message: "A referenced record does not exist." } };
  }

  if (INVALID_REQUEST_STATES.has(state)) {
    return clientErrorResponse(400);
  }

  if (BUSY_STATES.has(state)) {
    return { statusCode: 503, body: { code: "internal", message: "The server is busy. Try again." } };
  }

  return undefined;
};
