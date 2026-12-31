import type { Transaction } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TJson, TParityCase, TParityHandler } from "../types.ts";

type TCallNodeOptions = { trx: Transaction<TDatabase>; parityCase: TParityCase; handler: TParityHandler };

export const callNode = async ({ trx, parityCase, handler }: TCallNodeOptions): Promise<TJson> => {
  const { args, actorId, workspace, now } = parityCase;
  const result = await handler.run({ args: structuredClone(args), actorId, workspace, now: new Date(now), trx });

  return JSON.parse(JSON.stringify(result) ?? "null");
};
