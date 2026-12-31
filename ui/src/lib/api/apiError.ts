import { ERROR_CODES } from "@wrs/contract/rules/errorCodes";
import type { TErrorCode } from "@wrs/contract/common";

import { QUEUED_CODE, QUEUED_MESSAGE } from "@/constants/sync";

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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

export function isErrorCode(code: unknown): code is TErrorCode {
  return ERROR_CODES.some((errorCode) => errorCode === code);
}

export function isQueued(error: unknown) {
  return isRecord(error) && error.code === QUEUED_CODE;
}

export function networkError() {
  return new ApiError({ status: 0, code: "network", message: "Can't reach the server. Check your connection." });
}

export function toEnvelopeError({ body, status }: { body: unknown; status: number }) {
  if (isRecord(body) && isErrorCode(body.code) && typeof body.message === "string") {
    return new ApiError({ status, code: body.code, message: body.message, details: isRecord(body.details) ? body.details : undefined });
  }

  return new ApiError({ status, code: "internal", message: "Something went wrong." });
}
