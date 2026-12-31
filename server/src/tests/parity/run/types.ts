import type { Kysely, Transaction } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TErrorResponse } from "../../../lib/errors/clientErrorResponse.ts";
import type { TAppliedState, TCaseRun, TJson, TObservation, TRowDiff, TSequences, TState } from "../types.ts";

export type TSignature = {
  args: { name: string; type: string; hasDefault: boolean }[];
  isVoid: boolean;
};
export type TSignatures = ReadonlyMap<string, TSignature>;
export type TBase = { signatures: TSignatures; ids: ReadonlySet<string>; sequences: TSequences };

export type TOpenSides = { oracle: Kysely<TDatabase>; node: Kysely<TDatabase>; close: () => Promise<void> };
export type TWorker = { sides: TOpenSides; state: TState; notes: string[]; setup?: { key: string; applied: TAppliedState } };

export type TOracleSession = { role: string; settings: Record<string, string> };
export type TSideCall = {
  isReadOnly: boolean;
  hasMappedRows: boolean;
  session?: TOracleSession;
  run: (trx: Transaction<TDatabase>) => Promise<TJson>;
  toError: (error: unknown) => TErrorResponse;
};
export type TPerformedCall = Pick<TObservation, "outcome" | "transactionTime"> & { failure?: string };
export type TObservedCall = { observation: TObservation; mappedRows: TRowDiff[]; sessionLocks: string[]; failure?: string };
export type TNotedRun = TCaseRun & { orderNotes?: string[] };
