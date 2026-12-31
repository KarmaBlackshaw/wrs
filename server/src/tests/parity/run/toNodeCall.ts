import { toErrorResponse } from "../../../lib/errors/toErrorResponse.ts";
import type { TParityCase, TParityTarget } from "../types.ts";
import { callNode } from "./callNode.ts";
import type { TSideCall } from "./types.ts";

export const toNodeCall = ({ parityCase, target }: { parityCase: TParityCase; target: TParityTarget }): TSideCall => {
  const handler = target.get(parityCase.fn);

  if (!handler) {
    throw new Error(`No handler for ${parityCase.fn}.`);
  }

  return {
    isReadOnly: handler.kind === "read",
    hasMappedRows: false,
    run: (trx) => callNode({ trx, parityCase, handler }),
    toError: toErrorResponse,
  };
};
