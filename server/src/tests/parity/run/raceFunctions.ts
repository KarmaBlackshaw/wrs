import { WORKER_COUNT } from "../constants/parity.ts";
import type { TCaseRun, TCasesByFunction, TParityTarget, TRaceResult, TState, TTemplates } from "../types.ts";
import { raceFunction } from "./raceFunction.ts";
import { settleAll } from "./settleAll.ts";

type TRaceFunctionsOptions = {
  serverUrl: string;
  templates: TTemplates;
  functions: readonly string[];
  runs: readonly TCaseRun[];
  states: ReadonlyMap<string, TState>;
  target: TParityTarget;
  casesByFunction: TCasesByFunction;
  startedAt: string;
};

export const raceFunctions = async (options: TRaceFunctionsOptions): Promise<ReadonlyMap<string, TRaceResult[]>> => {
  const { functions, runs, casesByFunction, ...shared } = options;
  const results = new Map<string, TRaceResult[]>();
  const queue = functions.values();

  const work = async () => {
    for (const fn of queue) {
      const candidates = runs
        .filter(({ parityCase, oldOutcome }) => parityCase.fn === fn && ["recorded", "written"].includes(parityCase.source) && oldOutcome?.kind === "ok")
        .map(({ parityCase }) => parityCase);

      const races = await raceFunction({ ...shared, fn, candidates, named: casesByFunction[fn]?.races ?? [] });
      results.set(fn, races);
    }
  };

  await settleAll(Array.from({ length: WORKER_COUNT }, work));

  return results;
};
