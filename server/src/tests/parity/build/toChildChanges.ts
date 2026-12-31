import type { z } from "zod";
import type { TJson } from "../types.ts";
import { isJsonObject } from "./isJsonObject.ts";
import { toItemSchemas } from "./toItemSchemas.ts";
import { toSchemaLeaves } from "./toSchemaLeaves.ts";
import { toValueChanges } from "./toValueChanges.ts";

type TChildChange = { path: string[]; change: string; value?: TJson };

type TChildChangesOptions = {
  leaves: readonly z.core.JSONSchema.JSONSchema[];
  value: TJson | undefined;
  document: z.core.JSONSchema.JSONSchema;
  droppableKeys?: readonly string[];
};

export const toChildChanges = ({ leaves, value, document, droppableKeys }: TChildChangesOptions): TChildChange[] => {
  const toNodeChanges = (schemas: readonly z.core.JSONSchema._JSONSchema[], node: TJson | undefined): TChildChange[] => {
    const nodeLeaves = schemas.flatMap((schema) => toSchemaLeaves({ schema, document }));
    const own = toValueChanges({ leaves: nodeLeaves, value: node }).map((change) => ({ ...change, path: [] }));

    return [...own, ...toChildChanges({ leaves: nodeLeaves, value: node, document })];
  };

  if (Array.isArray(value)) {
    const [first, ...rest] = value;

    if (first === undefined) {
      return [];
    }

    return toNodeChanges(toItemSchemas(leaves), first).flatMap((change) =>
      change.value === undefined ? [] : [{ ...change, path: ["0", ...change.path], value: [change.value, ...rest] }]
    );
  }

  if (!isJsonObject(value)) {
    return [];
  }

  const keys = new Set(leaves.flatMap((leaf) => Object.keys(leaf.properties ?? {})));

  return [...keys].flatMap((key) => {
    const declaring = leaves.filter((leaf) => leaf.properties?.[key] !== undefined);
    const schemas = declaring.flatMap<z.core.JSONSchema._JSONSchema>((leaf) => leaf.properties?.[key] ?? []);
    const isOptional = declaring.some((leaf) => !leaf.required?.includes(key));
    const isDroppable = isOptional && (droppableKeys?.includes(key) ?? true);
    const leftOut: TChildChange[] = isDroppable ? [{ path: [], change: "left out" }] : [];
    const { [key]: current, ...others } = value;

    return [...leftOut, ...toNodeChanges(schemas, current)].map((change) => ({
      ...change,
      path: [key, ...change.path],
      value: change.value === undefined ? others : { ...value, [key]: change.value },
    }));
  });
};
