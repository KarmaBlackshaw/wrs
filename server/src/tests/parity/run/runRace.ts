import { compareSides } from "../compare/compareSides.ts";
import { applyState } from "../state/applyState.ts";
import type { TJson, TObservation, TParityCase, TParityTarget, TRaceResult, TState, TTemplates } from "../types.ts";
import { compareAnswers } from "./compareAnswers.ts";
import { openSides } from "./openSides.ts";
import { raceSide } from "./raceSide.ts";
import { readBase } from "./readBase.ts";
import { readInternalFailure } from "./readInternalFailure.ts";
import { settleAll } from "./settleAll.ts";
import { toComparableRows } from "./toComparableRows.ts";
import { toKnownIds } from "./toKnownIds.ts";
import { toNodeCall } from "./toNodeCall.ts";
import { toOracleCall } from "./toOracleCall.ts";
import { toPasswordMatcher } from "./toPasswordMatcher.ts";

type TRunRaceOptions = {
  serverUrl: string;
  templates: TTemplates;
  first: TParityCase;
  second: TParityCase;
  state: TState;
  target: TParityTarget;
};
type TRacedSide = Awaited<ReturnType<typeof raceSide>>;

const toObservation = ({ first, second, rows }: TRacedSide): TObservation => {
  const result: TJson = JSON.parse(JSON.stringify([first.outcome, second.outcome]));

  return { outcome: { kind: "ok", result }, rows, locks: [], strayRows: [], isAborted: false, transactionTime: first.transactionTime };
};

const toTimes = ({ first, second }: TRacedSide) => [[first.transactionTime], [second.transactionTime]];

const toWaitText = (hasWaited: boolean) => (hasWaited ? "waits for the first" : "does not wait");

export const runRace = async (options: TRunRaceOptions): Promise<Pick<TRaceResult, "hasWaited" | "differences" | "notes">> => {
  const { serverUrl, templates, first, second, state, target } = options;
  const sides = await openSides({ serverUrl, templates });

  try {
    const { signatures, ids: baseIds, sequences: baseSequences } = await readBase(sides.oracle);
    const { changes } = await applyState({ ...sides, state, setup: first.setup });
    const sequences = { ...baseSequences, ...first.sequences };

    const oldCalls = { sequences, first: toOracleCall({ parityCase: first, signatures }), second: toOracleCall({ parityCase: second, signatures }) };
    const nodeCalls = { sequences, first: toNodeCall({ parityCase: first, target }), second: toNodeCall({ parityCase: second, target }) };
    const [oracle, node] = await settleAll([raceSide({ db: sides.oracle, ...oldCalls }), raceSide({ db: sides.node, ...nodeCalls })]);

    if (!oracle || !node) {
      throw new Error("A side did not race.");
    }

    const internalFailure = readInternalFailure(oracle.first) ?? readInternalFailure(oracle.second);

    if (internalFailure != null) {
      throw new Error(internalFailure);
    }

    const raceOldAgain = async () => {
      const fresh = await openSides({ serverUrl, templates });

      try {
        await applyState({ ...fresh, state, setup: first.setup });
        const raced = await raceSide({ db: fresh.oracle, ...oldCalls });

        return raced;
      } finally {
        await fresh.close();
      }
    };

    const knownIds = toKnownIds({ baseIds, changes, cases: [first, second] });

    const { differences, orderNotes } = await compareAnswers({
      first: oracle,
      observeAgain: raceOldAgain,
      compare: (raced) =>
        compareSides({
          fn: first.fn,
          oracle: { ...toObservation(raced), rows: toComparableRows(raced) },
          node: toObservation(node),
          args: { first: first.args, second: second.args },
          knownIds,
          times: { oracle: toTimes(raced), node: toTimes(node) },
          isPasswordMatch: toPasswordMatcher(sides.oracle),
          isLockChecked: false,
        }),
    });

    const waitDifferences =
      oracle.hasWaited === node.hasWaited ? [] : [{ path: "second call", oracle: toWaitText(oracle.hasWaited), node: toWaitText(node.hasWaited) }];

    return { hasWaited: oracle.hasWaited, differences: [...waitDifferences, ...differences], notes: orderNotes };
  } finally {
    await sides.close();
  }
};
