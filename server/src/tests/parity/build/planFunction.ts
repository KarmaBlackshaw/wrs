import { readFunctionFacts } from "../oldSql/readFunctionFacts.ts";
import type { TSignature } from "../run/types.ts";
import type { TExclusion, TFunctionCases, TFunctionFacts, TOldObject, TParityCase } from "../types.ts";
import { buildCases } from "./buildCases.ts";
import { toExclusionGrounds } from "./toExclusionGrounds.ts";

type TPlanFunctionOptions = {
  fn: string;
  objects: readonly TOldObject[];
  signature: Pick<TSignature, "args"> | undefined;
  recorded: readonly TParityCase[];
  functionCases: TFunctionCases | undefined;
  exclusions: readonly TExclusion[];
  startedAt: string;
};

export type TFunctionPlan = {
  fn: string;
  facts: TFunctionFacts;
  hasArguments: boolean;
  hasBaseCase: boolean;
  recorded: readonly TParityCase[];
  cases: TParityCase[];
};

export const planFunction = (options: TPlanFunctionOptions): TFunctionPlan => {
  const { fn, objects, signature, recorded, functionCases, exclusions, startedAt } = options;
  const facts = readFunctionFacts({ fn, objects });
  const parameters = signature?.args ?? [];

  const { cases, hasBaseCase } = buildCases({
    fn,
    recorded,
    functionCases,
    defaultedArgs: parameters.filter(({ hasDefault }) => hasDefault).map(({ name }) => name),
    permissions: facts.permissions,
    startedAt,
  });

  const isExcluded = ({ name, recording }: TParityCase) => {
    const grounds = toExclusionGrounds(recording);

    return exclusions.some((exclusion) => exclusion.fn === fn && exclusion.caseName === name && grounds.includes(exclusion.reasonKind));
  };

  return { fn, facts, hasArguments: parameters.length > 0, hasBaseCase, recorded, cases: cases.filter((parityCase) => !isExcluded(parityCase)) };
};
