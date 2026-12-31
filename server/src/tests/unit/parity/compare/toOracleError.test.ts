import { describe, expect, test } from "vitest";
import { toOracleError } from "../../../parity/compare/toOracleError.ts";

const INTERNAL = { statusCode: 500, body: { code: "internal", message: "Something went wrong." } };
const ROLE_FORBIDDEN = { statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } };

const raise = ({ code, details, status }: { code: string; details: string | null; status: number }) => ({
  sqlstate: "PGRST",
  message: JSON.stringify({ code, message: "Some fields are invalid.", details, hint: null }),
  detail: JSON.stringify({ status, headers: {} }),
});

describe("toOracleError", () => {
  test("reads status, code, message and details of a raised error", () => {
    const error = raise({ code: "validation", details: '{"field":"amount"}', status: 400 });

    expect(toOracleError({ error, isAnonymous: false })).toStrictEqual({
      statusCode: 400,
      body: { code: "validation", message: "Some fields are invalid.", details: { field: "amount" } },
    });
  });

  test("leaves details out when the raised error has none", () => {
    const error = raise({ code: "not_found", details: null, status: 404 });

    expect(toOracleError({ error, isAnonymous: false })).toStrictEqual({
      statusCode: 404,
      body: { code: "not_found", message: "Some fields are invalid." },
    });
  });

  test("answers internal for a raised error that is not in the contract or not readable", () => {
    expect(toOracleError({ error: raise({ code: "made.up", details: null, status: 400 }), isAnonymous: false })).toStrictEqual(INTERNAL);
    expect(toOracleError({ error: { sqlstate: "PGRST", message: "not json" }, isAnonymous: false })).toStrictEqual(INTERNAL);
  });

  test.each([
    ["employees_username_unique", "employee.duplicate_username", "An employee with this username already exists."],
    ["expense_categories_name_unique", "expense_category.duplicate_name", "An expense category with this name already exists."],
    ["receipt_businesses_name_unique", "receipt.duplicate_name", "A business with this name already exists."],
    ["receipt_categories_name_unique", "receipt.duplicate_name", "A category with this name already exists."],
    ["receipt_tags_name_unique", "receipt.duplicate_name", "A tag with this name already exists."],
    ["payments_pkey", "conflict", "This record already exists."],
  ])("maps a duplicate key on %s", (constraint, code, message) => {
    const error = { sqlstate: "23505", message: `duplicate key value violates unique constraint "${constraint}"` };

    expect(toOracleError({ error, isAnonymous: false })).toStrictEqual({ statusCode: 409, body: { code, message } });
  });

  test("maps a missing reference", () => {
    expect(toOracleError({ error: { sqlstate: "23503", message: "violates foreign key" }, isAnonymous: false })).toStrictEqual({
      statusCode: 422,
      body: { code: "reference.not_found", message: "A referenced record does not exist." },
    });
  });

  test.each(["22P02", "22023", "23514", "23502", "22001", "22007", "22008"])("maps %s to an invalid request", (sqlstate) => {
    expect(toOracleError({ error: { sqlstate, message: "native text" }, isAnonymous: false })).toStrictEqual({
      statusCode: 400,
      body: { code: "validation", message: "The request is invalid." },
    });
  });

  test("maps missing rights by who calls", () => {
    const error = { sqlstate: "42501", message: "permission denied for schema api" };

    expect(toOracleError({ error, isAnonymous: false })).toStrictEqual(ROLE_FORBIDDEN);

    expect(toOracleError({ error, isAnonymous: true })).toStrictEqual({
      statusCode: 401,
      body: { code: "unauthorized", message: "Your session has expired. Log in again." },
    });
  });

  test("answers internal for any other state", () => {
    expect(toOracleError({ error: { sqlstate: "40P01", message: "deadlock detected" }, isAnonymous: true })).toStrictEqual(INTERNAL);
  });
});
