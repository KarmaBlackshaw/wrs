import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { compareSides } from "../compare/compareSides.ts";
import type { TCaseResult, TParityCase, TPasswordMatcher, TRecording, TRowDiff, TSequences } from "../types.ts";
import { compareAnswers } from "./compareAnswers.ts";
import { observeCall } from "./observeCall.ts";
import { toOracleCall } from "./toOracleCall.ts";
import type { TSignatures } from "./types.ts";

type TCompareWithRecordingOptions = {
  parityCase: TParityCase;
  recording: TRecording;
  oracle: Kysely<TDatabase>;
  sequences: TSequences;
  signatures: TSignatures;
  knownIds: ReadonlySet<string>;
  isPasswordMatch: TPasswordMatcher;
};
type TCheckedRecording = { recordingDifference?: TCaseResult; orderNotes: string[] };

export const compareWithRecording = async (options: TCompareWithRecordingOptions): Promise<TCheckedRecording> => {
  const { parityCase, recording, oracle, sequences, signatures, knownIds, isPasswordMatch } = options;
  const { now, mode, outcome, changes, transactionTime } = recording;
  const call = toOracleCall({ parityCase, signatures, now, mode });

  const { rows } = await oracle.selectNoFrom(sql<TRowDiff[]>`parity.to_rows(${JSON.stringify(changes)}::jsonb)`.as("rows")).executeTakeFirstOrThrow();

  const replay = async () => {
    const { observation } = await observeCall({ db: oracle, sequences, call, isLockRead: false });

    return observation;
  };

  const first = await replay();

  const { differences, notes, orderNotes } = await compareAnswers({
    first,
    observeAgain: replay,
    compare: (observation) => {
      // The state holds rows the test wrote earlier in the same transaction, so the recorded time also shows up in the replay.
      const times = [[transactionTime, observation.transactionTime]];

      return compareSides({
        fn: parityCase.fn,
        oracle: { outcome, rows, locks: [], strayRows: [], isAborted: false, transactionTime },
        node: observation,
        args: parityCase.args,
        knownIds,
        times: { oracle: times, node: times },
        isPasswordMatch,
        isLockChecked: false,
      });
    },
  });

  if (differences.length === 0) {
    return { orderNotes: orderNotes.map((note) => `compared with its recording: ${note}`) };
  }

  const recordingDifference: TCaseResult = {
    parityCase,
    verdict: "failed",
    differences,
    notes: ["compared with its recording: node is the old side's answer now", ...notes],
  };

  return { recordingDifference, orderNotes: [] };
};
