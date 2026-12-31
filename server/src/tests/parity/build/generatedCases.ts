import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import type { TParityCase } from "../types.ts";
import { isJsonObject } from "./isJsonObject.ts";
import { toChildChanges } from "./toChildChanges.ts";
import { toDerivedCase } from "./toDerivedCase.ts";
import { toSchemaDocument } from "./toSchemaDocument.ts";
import { toSchemaLeaves } from "./toSchemaLeaves.ts";

type TGeneratedOptions = { base: TParityCase; schema: z.ZodType; defaultedArgs: readonly string[] };

export const generatedCases = ({ base, schema, defaultedArgs }: TGeneratedOptions): TParityCase[] => {
  const document = toSchemaDocument(schema);
  const leaves = toSchemaLeaves({ schema: document, document });
  const changes = toChildChanges({ leaves, value: base.args, document, droppableKeys: defaultedArgs });
  const cases: TParityCase[] = [];

  for (const { path, change, value: args } of changes) {
    if (!isJsonObject(args) || isDeepStrictEqual(args, base.args)) {
      continue;
    }

    const name = `generated: ${path.join(".")} ${change}`;
    const isRepeat = cases.some((known) => known.name === name && isDeepStrictEqual(known.args, args));

    if (!isRepeat) {
      cases.push(toDerivedCase(base, { name, source: "generated", args }));
    }
  }

  return cases;
};
