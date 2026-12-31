import { BASE_STATE_HASH } from "../constants/parity.ts";
import type { TState } from "../types.ts";

export const readState = ({ states, stateHash }: { states: ReadonlyMap<string, TState>; stateHash: string }): TState => {
  if (stateHash === BASE_STATE_HASH) {
    return { hash: BASE_STATE_HASH, changes: [] };
  }

  const state = states.get(stateHash);

  if (!state) {
    throw new Error(`No recorded state ${stateHash}.`);
  }

  return state;
};
