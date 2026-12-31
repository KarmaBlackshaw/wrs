import type { TErrorResponse } from "../../../lib/errors/clientErrorResponse.ts";
import type { TRawError } from "../types.ts";
import { toRaisedError } from "./toRaisedError.ts";

const INTERNAL: TErrorResponse = { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };

const SESSION_EXPIRED: TErrorResponse = { statusCode: 401, body: { code: "unauthorized", message: "Your session has expired. Log in again." } };

const ROLE_FORBIDDEN: TErrorResponse = { statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } };

const MISSING_REFERENCE: TErrorResponse = { statusCode: 422, body: { code: "reference.not_found", message: "A referenced record does not exist." } };

const INVALID_REQUEST: TErrorResponse = { statusCode: 400, body: { code: "validation", message: "The request is invalid." } };

const DUPLICATE_RECORD: TErrorResponse = { statusCode: 409, body: { code: "conflict", message: "This record already exists." } };

const DUPLICATE_KEYS: Record<string, TErrorResponse> = {
  employees_username_unique: {
    statusCode: 409,
    body: { code: "employee.duplicate_username", message: "An employee with this username already exists." },
  },
  expense_categories_name_unique: {
    statusCode: 409,
    body: { code: "expense_category.duplicate_name", message: "An expense category with this name already exists." },
  },
  receipt_businesses_name_unique: { statusCode: 409, body: { code: "receipt.duplicate_name", message: "A business with this name already exists." } },
  receipt_categories_name_unique: { statusCode: 409, body: { code: "receipt.duplicate_name", message: "A category with this name already exists." } },
  receipt_tags_name_unique: { statusCode: 409, body: { code: "receipt.duplicate_name", message: "A tag with this name already exists." } },
};

const INVALID_REQUEST_STATES = new Set(["22P02", "22023", "23514", "23502", "22001", "22007", "22008"]);

export const toOracleError = ({ error, isAnonymous }: { error: TRawError; isAnonymous: boolean }): TErrorResponse => {
  const { sqlstate, message } = error;

  if (sqlstate === "PGRST") {
    return toRaisedError(error) ?? INTERNAL;
  }

  if (sqlstate === "23505") {
    const duplicate = Object.entries(DUPLICATE_KEYS).find(([constraint]) => message.includes(`"${constraint}"`));

    return duplicate?.[1] ?? DUPLICATE_RECORD;
  }

  if (sqlstate === "23503") {
    return MISSING_REFERENCE;
  }

  if (INVALID_REQUEST_STATES.has(sqlstate)) {
    return INVALID_REQUEST;
  }

  if (sqlstate === "42501") {
    return isAnonymous ? SESSION_EXPIRED : ROLE_FORBIDDEN;
  }

  return INTERNAL;
};
