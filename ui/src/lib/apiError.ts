import { isAuthError, isAuthRetryableFetchError, StorageApiError, type AuthError } from "@supabase/supabase-js";
import { ERROR_CODES } from "@wrs/contract/rules/errorCodes";
import type { TErrorCode } from "@wrs/contract/common";

import { QUEUED_CODE, QUEUED_MESSAGE } from "@/constants/sync";

type TApiErrorCode = TErrorCode | "network";

type TApiErrorInit = { status: number; code: TApiErrorCode; message: string; details?: Record<string, unknown> };

const NETWORK_ERROR: Omit<TApiErrorInit, "status"> = { code: "network", message: "Can't reach the server. Check your connection." };

const SESSION_EXPIRED: Omit<TApiErrorInit, "status"> = { code: "unauthorized", message: "Your session has expired. Log in again." };

const ROLE_FORBIDDEN: TApiErrorInit = { status: 403, code: "auth.role_forbidden", message: "Your role can't do this." };

const INVALID_REQUEST: TApiErrorInit = { status: 400, code: "validation", message: "The request is invalid." };

const TOO_MANY_ATTEMPTS: TApiErrorInit = { status: 429, code: "internal", message: "Too many attempts. Wait a moment." };

const SESSION_EXPIRED_CODES = new Set(["PGRST301", "PGRST302", "PGRST303"]);

const INVALID_REQUEST_CODES = new Set(["22P02", "22023", "23514", "23502", "22001", "22007", "22008"]);

const DUPLICATE_KEY: Partial<Record<string, TApiErrorInit>> = {
  employees_username_unique: { status: 409, code: "employee.duplicate_username", message: "An employee with this username already exists." },
  expense_categories_name_unique: { status: 409, code: "expense_category.duplicate_name", message: "An expense category with this name already exists." },
  receipt_businesses_name_unique: { status: 409, code: "receipt.duplicate_name", message: "A business with this name already exists." },
  receipt_categories_name_unique: { status: 409, code: "receipt.duplicate_name", message: "A category with this name already exists." },
  receipt_tags_name_unique: { status: 409, code: "receipt.duplicate_name", message: "A tag with this name already exists." },
};

const DUPLICATE_RECORD: TApiErrorInit = { status: 409, code: "conflict", message: "This record already exists." };

export class ApiError extends Error {
  status: number;
  code: TErrorCode | "network";
  details?: Record<string, unknown>;

  constructor({ status, code, message, details }: { status: number; code: TErrorCode | "network"; message: string; details?: Record<string, unknown> }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class QueuedError extends Error {
  constructor() {
    super(QUEUED_MESSAGE);
    this.name = "QueuedError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function isErrorCode(code: unknown): code is TErrorCode {
  return ERROR_CODES.some((errorCode) => errorCode === code);
}

function readText(source: Record<string, unknown>, key: string) {
  const value = source[key];

  return typeof value === "string" ? value : "";
}

function parseDetails(details: unknown) {
  if (isRecord(details)) {
    return details;
  }

  if (typeof details !== "string" || details === "") {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(details);

    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function fromAuthError(error: AuthError) {
  if (isAuthRetryableFetchError(error)) {
    return new ApiError({ status: 0, ...NETWORK_ERROR });
  }

  if (error.code === "invalid_credentials") {
    return new ApiError({ status: 401, code: "auth.invalid_credentials", message: "Wrong username or password." });
  }

  if (error.status === 429) {
    return new ApiError(TOO_MANY_ATTEMPTS);
  }

  if (error.status === 401 || error.code === "session_not_found" || error.code === "refresh_token_not_found") {
    return new ApiError({ status: 401, ...SESSION_EXPIRED });
  }

  return new ApiError({ status: error.status ?? 500, code: "internal", message: "Something went wrong." });
}

function fromStorageError(error: StorageApiError) {
  const parsedStatus = Number(error.statusCode);
  const status = Number.isInteger(parsedStatus) && parsedStatus >= 400 ? parsedStatus : error.status;

  if (status === 413) {
    return new ApiError({ status: 422, code: "file.too_large", message: "The file is larger than 10 MB." });
  }

  if (status === 415 || error.statusCode === "invalid_mime_type") {
    return new ApiError({ status: 422, code: "file.type_not_allowed", message: "Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded." });
  }

  if (status === 401) {
    return new ApiError({ status, ...SESSION_EXPIRED });
  }

  if (status === 403 || error.message.toLowerCase().includes("row-level security")) {
    return new ApiError(ROLE_FORBIDDEN);
  }

  if (status === 404) {
    return new ApiError({ status, code: "not_found", message: "Not found." });
  }

  if (status === 429) {
    return new ApiError(TOO_MANY_ATTEMPTS);
  }

  return new ApiError({ status, code: "internal", message: "Something went wrong." });
}

function fromPostgrestError({ error, status }: { error: Record<string, unknown>; status: number }) {
  const code = readText(error, "code");
  const message = readText(error, "message");

  if (status === 0) {
    return new ApiError({ status, ...NETWORK_ERROR });
  }

  if (isErrorCode(code)) {
    return new ApiError({ status, code, message, details: parseDetails(error.details) });
  }

  if (status === 401 || SESSION_EXPIRED_CODES.has(code)) {
    return new ApiError({ status: 401, ...SESSION_EXPIRED });
  }

  if (code === "23505") {
    const constraint = Object.keys(DUPLICATE_KEY).find((name) => message.includes(`"${name}"`));

    return new ApiError((constraint != null && DUPLICATE_KEY[constraint]) || DUPLICATE_RECORD);
  }

  if (code === "23503") {
    return new ApiError({ status: 422, code: "reference.not_found", message: "A referenced record does not exist." });
  }

  if (INVALID_REQUEST_CODES.has(code)) {
    return new ApiError(INVALID_REQUEST);
  }

  if (code === "42501" || status === 403) {
    return new ApiError(ROLE_FORBIDDEN);
  }

  if (status === 429) {
    return new ApiError(TOO_MANY_ATTEMPTS);
  }

  return new ApiError({ status: status || 500, code: "internal", message: "Something went wrong." });
}

export function isQueued(error: unknown) {
  return isRecord(error) && error.code === QUEUED_CODE;
}

export function toApiError({ error, status }: { error: unknown; status: number }) {
  if (error instanceof ApiError) {
    return error;
  }

  if (isAuthError(error)) {
    return fromAuthError(error);
  }

  if (error instanceof StorageApiError) {
    return fromStorageError(error);
  }

  if (isRecord(error)) {
    return fromPostgrestError({ error, status });
  }

  return new ApiError({ status: 0, ...NETWORK_ERROR });
}
