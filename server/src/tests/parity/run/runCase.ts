import { compareSides } from "../compare/compareSides.ts";
import { isCountedRun } from "../report/isCountedRun.ts";
import type { TAppliedState, TCasesByFunction, TParityCase, TParityTarget } from "../types.ts";
import { compareAnswers } from "./compareAnswers.ts";
import { compareWithRecording } from "./compareWithRecording.ts";
import { observeCall } from "./observeCall.ts";
import { readInternalFailure } from "./readInternalFailure.ts";
import { settleAll } from "./settleAll.ts";
import { toComparableRows } from "./toComparableRows.ts";
import { toKnownIds } from "./toKnownIds.ts";
import { toNodeCall } from "./toNodeCall.ts";
import { toOracleCall } from "./toOracleCall.ts";
import { toPasswordMatcher } from "./toPasswordMatcher.ts";
import { toUnhandledRun } from "./toUnhandledRun.ts";
import type { TBase, TNotedRun, TOpenSides } from "./types.ts";

type TRunCaseOptions = {
  parityCase: TParityCase;
  sides: Pick<TOpenSides, "oracle" | "node">;
  applied: Pick<TAppliedState, "changes" | "notes">;
  base: TBase;
  target: TParityTarget;
  casesByFunction: TCasesByFunction;
};

export const runCase = async (options: TRunCaseOptions): Promise<{ run: TNotedRun; hasLeftovers: boolean }> => {
  const { parityCase, sides, applied, base, target, casesByFunction } = options;
  const { fn, args, recording } = parityCase;
  const { signatures } = base;
  const sequences = { ...base.sequences, ...parityCase.sequences };
  const knownIds = toKnownIds({ baseIds: base.ids, changes: applied.changes, cases: [parityCase] });
  const isPasswordMatch = toPasswordMatcher(sides.oracle);
  const isHandled = target.has(fn);

  const { recordingDifference, orderNotes } = recording
    ? await compareWithRecording({ parityCase, recording, oracle: sides.oracle, sequences, signatures, knownIds, isPasswordMatch })
    : { recordingDifference: undefined, orderNotes: [] };

  const oldCall = toOracleCall({ parityCase, signatures });
  const observeOld = () => observeCall({ db: sides.oracle, sequences, call: oldCall, isLockRead: isHandled });

  const [oracle, node] = await settleAll([
    observeOld(),
    ...(isHandled ? [observeCall({ db: sides.node, sequences, call: toNodeCall({ parityCase, target }), isLockRead: true })] : []),
  ]);

  if (!oracle) {
    throw new Error("The old side was not observed.");
  }

  const hasLeftovers = [oracle, node].some((observed) => observed != null && observed.observation.strayRows.length + observed.sessionLocks.length > 0);
  const { outcome: oldOutcome } = oracle.observation;
  const internalFailure = readInternalFailure({ outcome: oldOutcome, failure: oracle.failure });

  if (internalFailure != null) {
    const { result } = toUnhandledRun({ parityCase, message: internalFailure });

    return { run: { parityCase, oldOutcome, result, recordingDifference, orderNotes }, hasLeftovers };
  }

  if (!node) {
    return { run: { parityCase, oldOutcome, recordingDifference, orderNotes }, hasLeftovers };
  }

  const compared = await compareAnswers({
    first: oracle,
    observeAgain: observeOld,
    compare: ({ observation, mappedRows }) =>
      compareSides({
        fn,
        oracle: { ...observation, rows: toComparableRows({ rows: observation.rows, mappedRows }) },
        node: node.observation,
        args,
        knownIds,
        times: { oracle: [[observation.transactionTime]], node: [[node.observation.transactionTime]] },
        isPasswordMatch,
        argsSchema: casesByFunction[fn]?.args,
        resultSchema: casesByFunction[fn]?.result,
        isDerivedCase: !isCountedRun({ parityCase }),
        isLockChecked: true,
      }),
  });

  const lockDifferences = node.sessionLocks.map((key) => ({
    path: `session lock ${key}`,
    oracle: "released with the transaction",
    node: "still held by the connection",
  }));

  const differences = [...compared.differences, ...lockDifferences];
  const verdict = differences.length === 0 ? "passed" : "failed";
  const allOrderNotes = [...orderNotes, ...compared.orderNotes];
  const notes = [...applied.notes, ...compared.notes, ...allOrderNotes];

  return {
    run: { parityCase, oldOutcome, result: { parityCase, verdict, differences, notes }, recordingDifference, orderNotes: allOrderNotes },
    hasLeftovers,
  };
};
