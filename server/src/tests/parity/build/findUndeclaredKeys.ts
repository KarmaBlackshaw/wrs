import type { z } from "zod";
import type { TJson, TJsonObject } from "../types.ts";
import { isJsonObject } from "./isJsonObject.ts";
import { toItemSchemas } from "./toItemSchemas.ts";
import { toSchemaDocument } from "./toSchemaDocument.ts";
import { toSchemaLeaves } from "./toSchemaLeaves.ts";

type TJsonSchema = z.core.JSONSchema.JSONSchema;

const isBranchOf = (leaf: TJsonSchema, value: TJsonObject) =>
  Object.entries(leaf.properties ?? {}).every(
    ([key, property]) => typeof property === "boolean" || property.const === undefined || property.const === value[key]
  );

const toMemberSchema = (leaf: TJsonSchema, key: string) => {
  const isRecord = leaf.propertyNames !== undefined;

  return leaf.properties?.[key] ?? (isRecord ? leaf.additionalProperties : undefined);
};

export const findUndeclaredKeys = ({ schema, args }: { schema: z.ZodType; args: TJsonObject }): string[] => {
  const document = toSchemaDocument(schema);

  const walk = (schemas: readonly z.core.JSONSchema._JSONSchema[], value: TJson): string[][] => {
    const leaves = schemas.flatMap((candidate) => toSchemaLeaves({ schema: candidate, document }));

    if (Array.isArray(value)) {
      return value.flatMap((item) => walk(toItemSchemas(leaves), item)).map((path) => ["*", ...path]);
    }

    if (!isJsonObject(value)) {
      return [];
    }

    const branches = leaves.filter((leaf) => isBranchOf(leaf, value));

    return Object.entries(value).flatMap(([key, member]) => {
      const members = branches.flatMap<z.core.JSONSchema._JSONSchema>((leaf) => toMemberSchema(leaf, key) ?? []);

      return members.length === 0 ? [[key]] : walk(members, member).map((path) => [key, ...path]);
    });
  };

  return [...new Set(walk([document], args).map((path) => path.join(".")))];
};
