import { applyState } from "../state/applyState.ts";
import { isMappedSource } from "../state/isMappedSource.ts";
import type { TAppliedState, TState } from "../types.ts";
import { toStateStep } from "./toStateStep.ts";
import type { TWorker } from "./types.ts";

type TMoveSidesOptions = { worker: TWorker; state: TState; setup?: readonly string[] };

export const moveSides = async ({ worker, state, setup = [] }: TMoveSidesOptions): Promise<Pick<TAppliedState, "changes" | "notes">> => {
  const { sides } = worker;
  const isSameState = worker.state.hash === state.hash;
  const setupKey = JSON.stringify(setup);

  if (worker.setup && (!isSameState || worker.setup.key !== setupKey)) {
    await worker.setup.applied.undo();
    worker.setup = undefined;
  }

  if (!isSameState) {
    const step = toStateStep({ from: worker.state, to: state });
    const { notes } = await applyState({ ...sides, state: step });
    worker.state = state;

    if (step.changes.some(({ table }) => isMappedSource(table))) {
      worker.notes = notes;
    }
  }

  if (setup.length > 0 && !worker.setup) {
    const applied = await applyState({ ...sides, state: { hash: state.hash, changes: [] }, setup });
    worker.setup = { key: setupKey, applied };
  }

  const { changes = [], notes = [] } = worker.setup?.applied ?? {};

  return { changes: [...state.changes, ...changes], notes: [...new Set([...worker.notes, ...notes])] };
};
