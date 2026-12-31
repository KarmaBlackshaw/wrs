import { describe, expect, test } from "vitest";
import { toStateStep } from "../../../parity/run/toStateStep.ts";
import type { TRowChange, TState } from "../../../parity/types.ts";

const BASE_ROWS = ["public.boats (1,old)", "public.boats (2,old)", "public.trips (1,old)"];

const FROM: TState = {
  hash: "from",
  changes: [
    { table: "public.boats", before: "(1,old)", after: "(1,new)" },
    { table: "public.boats", before: "(2,old)", after: null },
    { table: "public.trips", before: null, after: "(2,made)" },
  ],
};

const TO: TState = {
  hash: "to",
  changes: [
    { table: "public.boats", before: "(1,old)", after: "(1,newer)" },
    { table: "public.trips", before: "(1,old)", after: null },
    { table: "public.trips", before: null, after: "(2,made)" },
  ],
};

const apply = (rows: readonly string[], changes: readonly TRowChange[]) => {
  const removed = changes.flatMap(({ table, before }) => (before == null ? [] : [`${table} ${before}`]));
  const added = changes.flatMap(({ table, after }) => (after == null ? [] : [`${table} ${after}`]));

  expect(rows).toEqual(expect.arrayContaining(removed));

  return [...rows.filter((row) => !removed.includes(row)), ...added].sort();
};

describe("toStateStep", () => {
  test("leads from one state to the other", () => {
    const step = toStateStep({ from: FROM, to: TO });

    expect(step.hash).toBe("to");
    expect(apply(apply(BASE_ROWS, FROM.changes), step.changes)).toEqual(apply(BASE_ROWS, TO.changes));
  });

  test("leaves rows alone that both states share", () => {
    const { changes } = toStateStep({ from: FROM, to: TO });

    expect(JSON.stringify(changes)).not.toContain("made");
    expect(toStateStep({ from: TO, to: TO }).changes).toEqual([]);
  });

  test("leads back to the base", () => {
    const { changes } = toStateStep({ from: FROM, to: { hash: "base", changes: [] } });

    expect(apply(apply(BASE_ROWS, FROM.changes), changes)).toEqual(BASE_ROWS);
  });
});
