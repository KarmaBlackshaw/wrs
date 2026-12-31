import { inject } from "vitest";
import { runCases } from "../../run/runCases.ts";
import type { TCasesByFunction, TParityCase, TParityTarget } from "../../types.ts";
import type { TToy } from "./openToy.ts";
import { toyCases } from "./toyCases.ts";

type TRunToyOptions = { toy: TToy; cases: readonly TParityCase[]; target: TParityTarget; casesByFunction?: TCasesByFunction };

export const runToy = async ({ toy, cases, target, casesByFunction = toyCases }: TRunToyOptions) => {
  const { templates } = toy;
  const runs = await runCases({ serverUrl: inject("oracleUrl"), templates, cases, states: new Map(), target, casesByFunction });

  return runs;
};
