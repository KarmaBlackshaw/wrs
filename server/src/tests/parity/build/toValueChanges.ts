import type { z } from "zod";
import type { TJson } from "../types.ts";
import { toLeafChanges } from "./toLeafChanges.ts";
import { toNumberChanges } from "./toNumberChanges.ts";

const WRONG_VALUES: readonly { type: z.core.JSONSchema.JSONSchema["type"]; value: TJson }[] = [
  { type: "string", value: "x" },
  { type: "number", value: 1 },
  { type: "boolean", value: true },
  { type: "object", value: {} },
  { type: "array", value: [] },
];

const UNKNOWN_VALUE = "not-a-value";

export const toValueChanges = ({ leaves, value }: { leaves: readonly z.core.JSONSchema.JSONSchema[]; value: TJson | undefined }) => {
  const changes: { change: string; value: TJson }[] = [{ change: "null", value: null }];
  const types = leaves.flatMap((leaf) => leaf.type ?? []).map((type) => (type === "integer" ? "number" : type));
  const wrong = WRONG_VALUES.find((candidate) => !types.some((type) => type === candidate.type));
  const isEveryLeafTyped = leaves.length > 0 && leaves.every((leaf) => leaf.type !== undefined);

  if (isEveryLeafTyped && wrong) {
    changes.push({ change: "wrong type", value: wrong.value });
  }

  const allowed = leaves.flatMap((leaf) => leaf.enum ?? (leaf.const === undefined ? [] : [leaf.const]));

  if (allowed.length > 0) {
    const numbers = allowed.filter((option) => typeof option === "number");
    const unknown = numbers.length === allowed.length ? Math.max(...numbers) + 1 : UNKNOWN_VALUE;
    changes.push(...allowed.map((option) => ({ change: `value ${option}`, value: option })), { change: "unknown value", value: unknown });
  }

  const item = Array.isArray(value) ? value[0] : undefined;
  changes.push(...leaves.flatMap((leaf) => toLeafChanges({ leaf, value, item })));
  changes.push(...toNumberChanges({ leaves, value }).filter((added) => !changes.some((known) => known.value === added.value)));

  return changes;
};
