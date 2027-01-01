import type { TFunctionPlan } from "../build/planFunction.ts";
import { toExclusionGrounds } from "../build/toExclusionGrounds.ts";
import { raceFunctions } from "../run/raceFunctions.ts";
import { runCases } from "../run/runCases.ts";
import type { TCasesByFunction, TFunctionEvidence, TParityTarget, TState, TTemplates } from "../types.ts";
import { readSchemaProblems } from "./readSchemaProblems.ts";

type TReadEvidenceOptions = {
  serverUrl: string;
  templates: TTemplates;
  plans: readonly TFunctionPlan[];
  states: ReadonlyMap<string, TState>;
  target: TParityTarget;
  casesByFunction: TCasesByFunction;
  startedAt: string;
};

export const readEvidence = async ({ plans, startedAt, ...shared }: TReadEvidenceOptions) => {
  const { target, casesByFunction } = shared;
  const cases = plans.flatMap((plan) => plan.cases);
  const toKey = ({ fn, name }: { fn: string; name: string }) => `${fn} ${name}`;

  const firstRuns = await runCases({ ...shared, cases: cases.filter(({ permission }) => !permission) });
  const succeeded = new Set(firstRuns.filter(({ oldOutcome }) => oldOutcome?.kind === "ok").map(({ parityCase }) => toKey(parityCase)));

  const permissionRuns = await runCases({
    ...shared,
    cases: cases.filter(({ fn, permission }) => permission && succeeded.has(toKey({ fn, name: permission.origin }))),
  });
  const runs = [...firstRuns, ...permissionRuns];

  const locking = new Set(plans.filter(({ facts }) => facts.isLocking).map(({ fn }) => fn));
  const racing = plans.map(({ fn }) => fn).filter((fn) => target.has(fn) && (locking.has(fn) || (casesByFunction[fn]?.races ?? []).length > 0));

  // The automatic race takes its calls from these runs, and only a locking function has to wait in it.
  const lockingRuns = runs.filter(({ parityCase }) => locking.has(parityCase.fn));
  const races = await raceFunctions({ ...shared, functions: racing, runs: lockingRuns, startedAt });

  const functions = plans.map(({ fn, facts, hasArguments, hasBaseCase, recorded }): TFunctionEvidence => {
    const ownRuns = runs.filter(({ parityCase }) => parityCase.fn === fn);
    const schema = casesByFunction[fn]?.args;

    return {
      ...facts,
      fn,
      hasHandler: target.has(fn),
      hasSchema: schema != null,
      schemaProblems: schema ? readSchemaProblems({ schema, hasArguments, runs: ownRuns }) : [],
      hasBaseCase,
      runs: ownRuns,
      recorded: recorded.map(({ name, recording }) => ({ name, grounds: toExclusionGrounds(recording) })),
      races: races.get(fn) ?? [],
    };
  });

  return { runs, functions };
};
