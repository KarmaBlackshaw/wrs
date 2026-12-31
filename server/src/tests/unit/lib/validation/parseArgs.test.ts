import { describe, expect, test } from "vitest";
import { z } from "zod";
import { parseArgs } from "../../../../lib/validation/parseArgs.ts";

const schema = z.strictObject({
  id: z.uuid().optional(),
  body: z.strictObject({ lines: z.array(z.object({ qty: z.int() })) }).optional(),
  query: z.object({ page: z.int() }).optional(),
});

const toInvalidFields = (field: string) =>
  expect.objectContaining({ statusCode: 400, body: { code: "validation", message: "Some fields are invalid.", details: { field } } });

const INVALID_REQUEST = expect.objectContaining({ statusCode: 400, body: { code: "validation", message: "The request is invalid." } });

describe("parseArgs", () => {
  test("returns the parsed arguments", () => {
    expect(parseArgs(z.strictObject({ q: z.string().trim() }), { q: " a " })).toStrictEqual({ q: "a" });
  });

  test.each([
    { raw: { body: { lines: [{ qty: 1 }, { qty: 1.5 }] } }, field: "lines.1.qty" },
    { raw: { body: 1 }, field: "body" },
    { raw: { query: { page: "2" } }, field: "page" },
    { raw: { query: null }, field: "query" },
    { raw: { body: { lines: [], extra: 1 } }, field: "body" },
  ])("names the field $field inside body or query", ({ raw, field }) => {
    expect(() => parseArgs(schema, raw)).toThrow(toInvalidFields(field));
  });

  test.each([{ raw: { id: "1" } }, { raw: { extra: 1 } }, { raw: null }, { raw: [] }])("refuses $raw as a whole request", ({ raw }) => {
    expect(() => parseArgs(schema, raw)).toThrow(INVALID_REQUEST);
  });

  test("refuses an argument of a function without arguments", () => {
    expect(() => parseArgs(z.strictObject({}), { extra: 1 })).toThrow(INVALID_REQUEST);
  });
});
