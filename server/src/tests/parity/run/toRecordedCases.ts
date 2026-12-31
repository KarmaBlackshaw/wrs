import { toOracleError } from "../compare/toOracleError.ts";
import { toMicroseconds } from "../time/toMicroseconds.ts";
import type { TOutcome, TParityCase, TRecordedCall } from "../types.ts";

const toRoundedTime = (text: string) => {
  const time = toMicroseconds(text);

  if (time === undefined) {
    throw new Error(`Not a recorded time: "${text}"`);
  }

  return new Date(Math.floor((time + 500) / 1000)).toISOString();
};

const toOutcome = ({ outcome, actorId }: TRecordedCall): TOutcome =>
  outcome.kind === "ok" ? outcome : { kind: "error", ...toOracleError({ error: outcome.error, isAnonymous: actorId == null }) };

const toOldError = ({ outcome }: TRecordedCall) =>
  outcome.kind === "error" ? { sqlstate: outcome.error.sqlstate, constraint: outcome.error.constraint } : undefined;

export const toRecordedCases = (calls: readonly TRecordedCall[]): TParityCase[] => {
  const counts = new Map<string, number>();

  return calls.map((call) => {
    const { file, fn, args, actorId, workspace, now, transactionTime, mode, sequences, hasOwnTriggers, hasOrphanLogin, stateHash, changes } = call;
    const prefix = `${file} ${fn}`;
    const count = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, count);

    return {
      name: `${prefix} ${count}`,
      fn,
      source: "recorded",
      args,
      actorId,
      workspace,
      now: toRoundedTime(now),
      stateHash,
      sequences,
      recording: { now, transactionTime, mode, outcome: toOutcome(call), changes, hasOwnTriggers, hasOrphanLogin, oldError: toOldError(call) },
    };
  });
};
