import { errorCodes } from "fastify";
import { describe, expect, test } from "vitest";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { toErrorResponse } from "../../../../lib/errors/toErrorResponse.ts";

const INTERNAL = { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };

const INVALID = { code: "validation", message: "The request is invalid." };

describe("toErrorResponse", () => {
  test("keeps the status and envelope of a DomainError", () => {
    const error = new DomainError({ statusCode: 409, code: "conflict", message: "Already there." });

    expect(toErrorResponse(error)).toStrictEqual({ statusCode: 409, body: { code: "conflict", message: "Already there." } });
  });

  test("keeps the details of a DomainError", () => {
    const error = new DomainError({ statusCode: 422, code: "validation", message: "Bad field.", details: { field: "name" } });

    expect(toErrorResponse(error)).toStrictEqual({ statusCode: 422, body: { code: "validation", message: "Bad field.", details: { field: "name" } } });
  });

  test.each([
    { error: new errorCodes.FST_ERR_CTP_INVALID_CONTENT_LENGTH(), statusCode: 400, body: INVALID },
    { error: new errorCodes.FST_ERR_CTP_BODY_TOO_LARGE(), statusCode: 413, body: { code: "validation", message: "The request is too large." } },
    {
      error: new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE(),
      statusCode: 415,
      body: { code: "validation", message: "This content type is not supported." },
    },
    { error: new errorCodes.FST_ERR_MAX_PARAM_LENGTH("/long"), statusCode: 414, body: INVALID },
  ])("maps a Fastify $statusCode", ({ error, statusCode, body }) => {
    expect(toErrorResponse(error)).toStrictEqual({ statusCode, body });
  });

  test("answers 500 for a Fastify error of 500 or more", () => {
    expect(toErrorResponse(new errorCodes.FST_ERR_REP_ALREADY_SENT("/api/test", "GET"))).toStrictEqual(INTERNAL);
  });

  test("ignores the status of an error that is not from Fastify", () => {
    const error = Object.assign(new Error("Token rejected by a library."), { statusCode: 401 });

    expect(toErrorResponse(error)).toStrictEqual(INTERNAL);
  });

  test("answers 500 for a thrown string", () => {
    expect(toErrorResponse("boom")).toStrictEqual(INTERNAL);
  });
});
