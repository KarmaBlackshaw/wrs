import type { z } from "zod";
import type { TJson } from "../types.ts";
import { toNotWhole } from "./toNotWhole.ts";

const UNKNOWN_UUID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const TOO_LONG_LENGTH = 1001;

type TLeafOptions = { leaf: z.core.JSONSchema.JSONSchema; value: TJson | undefined; item: TJson | undefined };

export const toLeafChanges = ({ leaf, value, item }: TLeafOptions) => {
  const types = [leaf.type].flat();
  const changes: { change: string; value: TJson }[] = [];

  const addNumber = (change: string, limit: number | boolean | undefined, step: number) => {
    if (typeof limit === "number" && Math.abs(limit) !== Number.MAX_SAFE_INTEGER) {
      changes.push({ change, value: limit + step });
    }
  };

  const addText = (change: string, length: number) => {
    if (length >= 0) {
      changes.push({ change, value: "a".repeat(length) });
    }
  };

  const addList = (change: string, length: number) => {
    if (length === 0) {
      changes.push({ change, value: [] });
    } else if (length > 0 && item !== undefined) {
      changes.push({ change, value: Array.from({ length }, () => item) });
    }
  };

  const toTooLongLength = (limit = 0) => Math.max(TOO_LONG_LENGTH, limit * 2);

  addNumber("below minimum", leaf.minimum, -1);
  addNumber("at minimum", leaf.minimum, 0);
  addNumber("below exclusive minimum", leaf.exclusiveMinimum, -1);
  addNumber("at exclusive minimum", leaf.exclusiveMinimum, 0);
  addNumber("at maximum", leaf.maximum, 0);
  addNumber("above maximum", leaf.maximum, 1);
  addNumber("at exclusive maximum", leaf.exclusiveMaximum, 0);
  addNumber("above exclusive maximum", leaf.exclusiveMaximum, 1);

  if (types.includes("integer")) {
    changes.push({ change: "not whole", value: toNotWhole({ leaf, value }) });
  }

  if (leaf.minLength !== undefined) {
    addText("below minLength", leaf.minLength - 1);
    addText("at minLength", leaf.minLength);
  }

  if (leaf.maxLength !== undefined) {
    addText("at maxLength", leaf.maxLength);
    addText("above maxLength", leaf.maxLength + 1);
  }

  if (leaf.minItems !== undefined) {
    addList("below minItems", leaf.minItems - 1);
    addList("at minItems", leaf.minItems);
  }

  if (leaf.maxItems !== undefined) {
    addList("at maxItems", leaf.maxItems);
    addList("above maxItems", leaf.maxItems + 1);
  }

  if (leaf.format === "uuid") {
    changes.push({ change: "bad uuid", value: "not-a-uuid" }, { change: "unknown uuid", value: UNKNOWN_UUID });
  } else if (types.includes("string") && leaf.enum === undefined && leaf.const === undefined) {
    addText("too long", toTooLongLength(leaf.maxLength));

    if (leaf.format === undefined && leaf.pattern === undefined) {
      changes.push({ change: "only spaces", value: " ".repeat(Math.max(1, leaf.minLength ?? 0)) });
    }
  }

  if (types.includes("array")) {
    addList("empty list", 0);
    addList("too long", toTooLongLength(leaf.maxItems));
  }

  return changes;
};
