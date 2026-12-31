import { DatabaseError } from "pg";
import { toOracleError } from "../compare/toOracleError.ts";
import type { TParityCase, TRawError } from "../types.ts";
import { callOracle } from "./callOracle.ts";
import { describeError } from "./describeError.ts";
import { toOracleSession } from "./toOracleSession.ts";
import type { TSideCall, TSignatures } from "./types.ts";

type TOracleCallOptions = { parityCase: TParityCase; signatures: TSignatures; now?: string; mode?: string };

const toRawError = (error: unknown): TRawError => {
  if (error instanceof DatabaseError) {
    return { sqlstate: error.code ?? "", message: error.message, detail: error.detail, constraint: error.constraint };
  }

  return { sqlstate: "", message: describeError(error) };
};

export const toOracleCall = ({ parityCase, signatures, now = parityCase.now, mode = "" }: TOracleCallOptions): TSideCall => {
  const { fn, actorId, workspace } = parityCase;
  const signature = signatures.get(fn);

  if (!signature) {
    throw new Error(`The old database has no function api.${fn}.`);
  }

  return {
    isReadOnly: false,
    hasMappedRows: true,
    session: toOracleSession({ actorId, workspace, now, mode }),
    run: (trx) => callOracle({ trx, parityCase, signature }),
    toError: (error) => toOracleError({ error: toRawError(error), isAnonymous: actorId == null }),
  };
};
