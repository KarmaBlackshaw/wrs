import type { TErrorEnvelope } from "@wrs/contract/common";

export type TErrorResponse = { statusCode: number; body: TErrorEnvelope };

const INVALID_REQUEST: TErrorEnvelope = { code: "validation", message: "The request is invalid." };

const CLIENT_ERRORS: Partial<Record<number, TErrorEnvelope>> = {
  404: { code: "not_found", message: "Not found." },
  413: { code: "validation", message: "The request is too large." },
  415: { code: "validation", message: "This content type is not supported." },
};

export const clientErrorResponse = (statusCode: number): TErrorResponse => ({ statusCode, body: CLIENT_ERRORS[statusCode] ?? INVALID_REQUEST });
