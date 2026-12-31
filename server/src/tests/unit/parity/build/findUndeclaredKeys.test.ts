import { describe, expect, it } from "vitest";
import { z } from "zod";
import { findUndeclaredKeys } from "../../../parity/build/findUndeclaredKeys.ts";
import type { TJsonObject } from "../../../parity/types.ts";

describe("findUndeclaredKeys", () => {
  it("finds a key the schema does not declare, at every level", () => {
    const schema = z.object({ body: z.object({ amount: z.int(), lines: z.array(z.object({ qty: z.int() })).optional() }) });
    const args: TJsonObject = { body: { amount: 1, memo: "x", lines: [{ qty: 1 }, { qty: 2, unit: "pc" }, { unit: "pc" }] }, dryRun: true };

    expect(findUndeclaredKeys({ schema, args })).toEqual(["body.memo", "body.lines.*.unit", "dryRun"]);
  });

  it("finds every key under an open schema", () => {
    expect(findUndeclaredKeys({ schema: z.any(), args: { body: { amount: 1 } } })).toEqual(["body"]);
    expect(findUndeclaredKeys({ schema: z.object({ body: z.unknown() }), args: { body: { amount: 1 } } })).toEqual(["body.amount"]);
    expect(findUndeclaredKeys({ schema: z.looseObject({ id: z.string() }), args: { id: "a", note: "x" } })).toEqual(["note"]);
  });

  it("accepts any key of a record and of free JSON", () => {
    const schema = z.object({ prices: z.record(z.string(), z.object({ price: z.int() })), args: z.record(z.string(), z.json()) });

    expect(findUndeclaredKeys({ schema, args: { prices: { a: { price: 1 }, b: { price: 1, old: 2 } }, args: { any: { deep: [{ key: 1 }] } } } })).toEqual([
      "prices.b.old",
    ]);
  });

  it("reads only the branch of a union that the value belongs to", () => {
    const schema = z.discriminatedUnion("kind", [z.object({ kind: z.literal("in"), from: z.string() }), z.object({ kind: z.literal("out"), to: z.string() })]);

    expect(findUndeclaredKeys({ schema, args: { kind: "in", from: "a" } })).toEqual([]);
    expect(findUndeclaredKeys({ schema, args: { kind: "in", from: "a", to: "b" } })).toEqual(["to"]);
  });
});
