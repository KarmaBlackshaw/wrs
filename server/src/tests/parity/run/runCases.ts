import { WORKER_COUNT } from "../constants/parity.ts";
import type { TCasesByFunction, TParityCase, TParityTarget, TState, TTemplates } from "../types.ts";
import { describeError } from "./describeError.ts";
import { groupCases, type TCaseGroup } from "./groupCases.ts";
import { moveSides } from "./moveSides.ts";
import { readBase } from "./readBase.ts";
import { readState } from "./readState.ts";
import { runCase } from "./runCase.ts";
import { settleAll } from "./settleAll.ts";
import { startWorker } from "./startWorker.ts";
import { toUnhandledRun } from "./toUnhandledRun.ts";
import type { TBase, TNotedRun, TWorker } from "./types.ts";

type TRunCasesOptions = {
  serverUrl: string;
  templates: TTemplates;
  cases: readonly TParityCase[];
  states: ReadonlyMap<string, TState>;
  target: TParityTarget;
  casesByFunction: TCasesByFunction;
};

export const runCases = async ({ serverUrl, templates, cases, states, target, casesByFunction }: TRunCasesOptions): Promise<TNotedRun[]> => {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();

  if (timeZone !== "UTC") {
    throw new Error(`The verdicts depend on the time zone of the process: it is ${timeZone} and must be UTC. Run npm run parity, or set TZ=UTC.`);
  }

  const groups = groupCases(cases);
  const queue = groups.values();
  const workers: TWorker[] = [];
  const runs: TNotedRun[] = [];

  const runGroup = async ({ worker, group, base }: { worker: TWorker; group: TCaseGroup; base: TBase }) => {
    for (const { position, parityCase } of group) {
      const { stateHash, setup } = parityCase;
      let isSpoiled: boolean;

      try {
        const applied = await moveSides({ worker, state: readState({ states, stateHash }), setup });
        const { run, hasLeftovers } = await runCase({ parityCase, sides: worker.sides, applied, base, target, casesByFunction });
        runs[position] = run;
        isSpoiled = hasLeftovers;
      } catch (error) {
        runs[position] = toUnhandledRun({ parityCase, message: describeError(error) });
        isSpoiled = true;
      }

      if (isSpoiled) {
        await worker.sides.close();
        const fresh = await startWorker({ serverUrl, templates });
        Object.assign(worker, fresh);
      }
    }
  };

  try {
    while (workers.length < Math.min(WORKER_COUNT, groups.length)) {
      const worker = await startWorker({ serverUrl, templates });
      workers.push(worker);
    }

    if (workers[0]) {
      const base = await readBase(workers[0].sides.oracle);

      await settleAll(
        workers.map(async (worker) => {
          for (const group of queue) {
            await runGroup({ worker, group, base });
          }
        })
      );
    }
  } finally {
    for (const { sides } of workers) {
      await sides.close();
    }
  }

  const lost = cases.filter(({ name }, position) => runs[position]?.parityCase.name !== name);

  if (lost.length > 0) {
    throw new Error(`No result for ${lost.map(({ fn, name }) => `${fn}, ${name}`).join("; ")}`);
  }

  return runs;
};
