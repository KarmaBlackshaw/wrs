import type { z } from "zod";

type TJsonSchema = z.core.JSONSchema.JSONSchema;

const DEFINITION_PREFIX = "#/$defs/";

export const toSchemaLeaves = ({ schema, document }: { schema: z.core.JSONSchema._JSONSchema; document: TJsonSchema }): TJsonSchema[] => {
  if (typeof schema === "boolean" || schema.type === "null") {
    return [];
  }

  if (schema.$ref !== undefined) {
    const target = schema.$ref === "#" ? document : document.$defs?.[schema.$ref.slice(DEFINITION_PREFIX.length)];

    return target ? toSchemaLeaves({ schema: target, document }) : [];
  }

  const branches = schema.anyOf ?? schema.oneOf;

  return branches ? branches.flatMap((branch) => toSchemaLeaves({ schema: branch, document })) : [schema];
};
