import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readSchemaProblems } from "../../../parity/report/readSchemaProblems.ts";
import type { TCaseRun, TCaseSource, TJsonObject } from "../../../parity/types.ts";
import { toError } from "./support/toError.ts";
import { toRun } from "./support/toRun.ts";

const toCall = ({ name, args, source, isRefused = false }: { name: string; args: TJsonObject; source?: TCaseSource; isRefused?: boolean }): TCaseRun => {
  const run = toRun({ name, source, ...(isRefused && { oldOutcome: toError("validation") }) });

  return { ...run, parityCase: { ...run.parityCase, args } };
};

const good = toCall({ name: "good", args: { amount: 1 } });
const generated = toCall({ name: "generated: amount null", args: { amount: null }, source: "generated" });
const schema = z.object({ amount: z.int().max(10) });

describe("readSchemaProblems", () => {
  it("has none for a schema that takes every accepted call", () => {
    const refused = toCall({ name: "refused", args: { amount: "x", extra: 1 }, isRefused: true });

    expect(readSchemaProblems({ schema, hasArguments: true, runs: [good, refused, generated], ignoredKeys: [] })).toEqual([]);
  });

  it("names the accepted calls the schema refuses", () => {
    const runs = [good, generated, toCall({ name: "big", args: { amount: 11 } }), toCall({ name: "written: bigger", args: { amount: 12 }, source: "written" })];

    expect(readSchemaProblems({ schema, hasArguments: true, runs, ignoredKeys: [] })).toEqual([
      expect.stringMatching(/^args refuses 2 calls the old function accepts, the first is big: amount: /),
    ]);
  });

  it("names the keys the schema does not declare", () => {
    const runs = [generated, toCall({ name: "a", args: { amount: 1, note: "x" } }), toCall({ name: "b", args: { amount: 1, note: "y" } })];

    expect(readSchemaProblems({ schema, hasArguments: true, runs, ignoredKeys: [] })).toEqual(["args does not declare note"]);
  });

  it("needs a generated case only from a function with arguments", () => {
    expect(readSchemaProblems({ schema: z.any(), hasArguments: true, runs: [good], ignoredKeys: [] })).toEqual([
      "args does not declare amount",
      "no case came out of args",
    ]);

    expect(readSchemaProblems({ schema: z.object({}), hasArguments: false, runs: [toCall({ name: "none", args: {} })], ignoredKeys: [] })).toEqual([]);
  });
});
