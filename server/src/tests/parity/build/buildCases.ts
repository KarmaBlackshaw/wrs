import type { TFunctionCases, TParityCase, TPermission } from "../types.ts";
import { accessCases } from "./accessCases.ts";
import { clockCases } from "./clockCases.ts";
import { findRichestSuccess } from "./findRichestSuccess.ts";
import { generatedCases } from "./generatedCases.ts";
import { permissionCases } from "./permissionCases.ts";
import { toUniqueNames } from "./toUniqueNames.ts";
import { toWrittenCase } from "./toWrittenCase.ts";

type TBuildCasesOptions = {
  fn: string;
  recorded: readonly TParityCase[];
  functionCases: TFunctionCases | undefined;
  defaultedArgs: readonly string[];
  permissions: readonly TPermission[];
  startedAt: string;
};

export const buildCases = ({ fn, recorded, functionCases, defaultedArgs, permissions, startedAt }: TBuildCasesOptions) => {
  const written = toUniqueNames((functionCases?.cases ?? []).map((writtenCase) => toWrittenCase({ fn, written: writtenCase, startedAt })));
  const base = findRichestSuccess(recorded) ?? written[0];

  if (!base) {
    return { cases: [...recorded], hasBaseCase: false };
  }

  const generated = functionCases ? generatedCases({ base, schema: functionCases.args, defaultedArgs }) : [];
  const origins = [base, ...written.filter((writtenCase) => writtenCase !== base)];
  const permission = origins.flatMap((origin) => permissionCases({ origin, isBase: origin === base, permissions }));
  const built = toUniqueNames([...written, ...accessCases(base), ...permission, ...clockCases(base), ...generated]);

  return { cases: [...recorded, ...built], hasBaseCase: true };
};
