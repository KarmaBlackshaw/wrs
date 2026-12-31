import { BASE_STATE_HASH } from "../constants/parity.ts";
import type { TParityCase, TParityTarget, TRace, TRaceCall, TRaceResult, TState, TTemplates } from "../types.ts";
import { describeError } from "./describeError.ts";
import { readState } from "./readState.ts";
import { runRace } from "./runRace.ts";

type TRaceFunctionOptions = {
  serverUrl: string;
  templates: TTemplates;
  fn: string;
  candidates: readonly TParityCase[];
  named: readonly TRace[];
  states: ReadonlyMap<string, TState>;
  target: TParityTarget;
  startedAt: string;
};

const MAX_AUTOMATIC_RACES = 3;

export const raceFunction = async (options: TRaceFunctionOptions): Promise<TRaceResult[]> => {
  const { serverUrl, templates, fn, candidates, named, states, target, startedAt } = options;

  const race = async ({ name, first, second }: { name: string; first: TParityCase; second: TParityCase }): Promise<TRaceResult> => {
    try {
      const state = readState({ states, stateHash: first.stateHash });
      const raced = await runRace({ serverUrl, templates, first, second, state, target });

      return { name, fn, ...raced };
    } catch (error) {
      const differences = [{ path: "race", oracle: "runs to its end", node: `stopped: ${describeError(error)}` }];

      return { name, fn, hasWaited: false, differences, notes: [] };
    }
  };

  const toRaceCase = ({ now = startedAt, ...call }: TRaceCall, { name, setup }: TRace): TParityCase => ({
    ...call,
    name: `race: ${name}`,
    source: "written",
    now,
    stateHash: BASE_STATE_HASH,
    setup,
    sequences: {},
  });

  const results: TRaceResult[] = [];

  for (const candidate of candidates.slice(0, MAX_AUTOMATIC_RACES)) {
    const result = await race({ name: `automatic, ${candidate.name}`, first: candidate, second: candidate });
    results.push(result);

    if (result.hasWaited) {
      break;
    }
  }

  for (const pair of named) {
    const result = await race({ name: pair.name, first: toRaceCase(pair.first, pair), second: toRaceCase(pair.second, pair) });
    results.push(result);
  }

  return results;
};
