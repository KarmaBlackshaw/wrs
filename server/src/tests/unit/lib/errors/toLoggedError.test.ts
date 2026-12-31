import { DatabaseError } from "pg";
import { describe, expect, test } from "vitest";
import { toLoggedError } from "../../../../lib/errors/toLoggedError.ts";

const SECRET = "hunter2-secret";

const leakyError = () =>
  Object.assign(new DatabaseError("duplicate key", 0, "error"), {
    code: "23505",
    constraint: "sessions_pkey",
    detail: `Key (token_hash)=(${SECRET}) already exists.`,
    where: SECRET,
    client: { password: SECRET },
    parameters: [SECRET],
  });

describe("toLoggedError", () => {
  test("keeps only the type, message, stack, code and constraint", () => {
    const error = leakyError();

    const logged = toLoggedError(error);

    expect(logged).toStrictEqual({
      type: "DatabaseError",
      message: "duplicate key",
      stack: error.stack,
      code: "23505",
      constraint: "sessions_pkey",
    });

    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });

  test("leaves out a code and a constraint that are not there", () => {
    const error = new TypeError("boom");

    expect(toLoggedError(error)).toStrictEqual({ type: "TypeError", message: "boom", stack: error.stack });
  });

  test.each([
    { value: null, type: "object", message: "" },
    { value: undefined, type: "undefined", message: "" },
    { value: "boom", type: "string", message: "boom" },
    { value: { detail: SECRET }, type: "object", message: "" },
  ])("does not throw for a logged $type that is not an Error", ({ value, type, message }) => {
    const logged: unknown = Reflect.apply(toLoggedError, undefined, [value]);

    expect(logged).toStrictEqual({ type, message, stack: "" });
  });
});
