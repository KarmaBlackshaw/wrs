import { BASE_STATE_HASH } from "../constants/parity.ts";
import type { TParityCase, TWrittenCase } from "../types.ts";

export const toWrittenCase = ({ fn, written, startedAt }: { fn: string; written: TWrittenCase; startedAt: string }): TParityCase => ({
  ...written,
  name: `written: ${written.name}`,
  fn,
  source: "written",
  now: written.now ?? startedAt,
  stateHash: BASE_STATE_HASH,
  sequences: {},
});
