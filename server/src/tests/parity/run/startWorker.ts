import { BASE_STATE_HASH } from "../constants/parity.ts";
import type { TTemplates } from "../types.ts";
import { openSides } from "./openSides.ts";
import type { TWorker } from "./types.ts";

export const startWorker = async (options: { serverUrl: string; templates: TTemplates }): Promise<TWorker> => {
  const sides = await openSides(options);

  return { sides, state: { hash: BASE_STATE_HASH, changes: [] }, notes: [], setup: undefined };
};
