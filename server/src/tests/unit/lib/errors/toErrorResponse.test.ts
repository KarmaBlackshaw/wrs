import { errorCodes } from "fastify";
import { DatabaseError } from "pg";
import { describe, expect, test } from "vitest";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { toErrorResponse } from "../../../../lib/errors/toErrorResponse.ts";

const INTERNAL = { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };

const INVALID = { code: "validation", message: "The request is invalid." };

const BUSY = { statusCode: 503, body: { code: "internal", message: "The server is busy. Try again." } };

const databaseError = (fields: { code: string; constraint?: string }) =>
  Object.assign(new DatabaseError("Key (username)=(secret) is wrong.", 0, "error"), fields);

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

  test.each([
    { constraint: "employees_username_unique", code: "employee.duplicate_username", message: "An employee with this username already exists." },
    {
      constraint: "expense_categories_name_unique",
      code: "expense_category.duplicate_name",
      message: "An expense category with this name already exists.",
    },
    { constraint: "receipt_businesses_name_unique", code: "receipt.duplicate_name", message: "A business with this name already exists." },
    { constraint: "receipt_categories_name_unique", code: "receipt.duplicate_name", message: "A category with this name already exists." },
    { constraint: "receipt_tags_name_unique", code: "receipt.duplicate_name", message: "A tag with this name already exists." },
    { constraint: "sessions_pkey", code: "conflict", message: "This record already exists." },
    { constraint: undefined, code: "conflict", message: "This record already exists." },
  ])("answers 409 $code for a duplicate on $constraint", ({ constraint, code, message }) => {
    expect(toErrorResponse(databaseError({ code: "23505", constraint }))).toStrictEqual({ statusCode: 409, body: { code, message } });
  });

  test("answers 409 role.duplicate_name and names the field for a duplicate role name", () => {
    expect(toErrorResponse(databaseError({ code: "23505", constraint: "roles_name_unique" }))).toStrictEqual({
      statusCode: 409,
      body: { code: "role.duplicate_name", message: "A role with this name already exists.", details: { field: "name" } },
    });
  });

  test("answers 422 for a missing reference", () => {
    expect(toErrorResponse(databaseError({ code: "23503" }))).toStrictEqual({
      statusCode: 422,
      body: { code: "reference.not_found", message: "A referenced record does not exist." },
    });
  });

  test.each(["22P02", "22023", "23514", "23502", "22001", "22007", "22008", "22021"])("answers 400 for SQLSTATE %s", (code) => {
    expect(toErrorResponse(databaseError({ code }))).toStrictEqual({ statusCode: 400, body: INVALID });
  });

  test.each(["55P03", "40P01", "40001", "57P01", "57P02", "57P03", "53300"])("answers 503 for SQLSTATE %s", (code) => {
    expect(toErrorResponse(databaseError({ code }))).toStrictEqual(BUSY);
  });

  test.each(["42501", "42P01", "23P01", "XX000"])("answers 500 for SQLSTATE %s", (code) => {
    expect(toErrorResponse(databaseError({ code }))).toStrictEqual(INTERNAL);
  });

  test.each([new Error("Connection terminated unexpectedly"), Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" })])(
    "answers 500 for the socket error $message",
    (error) => {
      expect(toErrorResponse(error)).toStrictEqual(INTERNAL);
    }
  );
});
