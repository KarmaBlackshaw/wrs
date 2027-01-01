import type { Kysely } from "kysely";
import type { buildApp } from "../../../app.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { addTableCommitGate } from "./addTableCommitGate.ts";
import { holdAdvisoryKey } from "./holdAdvisoryKey.ts";
import { postRpc, type TPostRpcCall } from "./postRpc.ts";
import { startTracked } from "./startTracked.ts";
import { waitForLockWait } from "./waitForLockWait.ts";

const GATE_KEY = 7201;

type TPostBehindGateOptions = {
  app: ReturnType<typeof buildApp>;
  db: Kysely<TDatabase>;
  cookies: Record<string, string>;
  gate: Pick<Parameters<typeof addTableCommitGate>[0], "table" | "event">;
  first: TPostRpcCall;
  second: TPostRpcCall;
};

export const postBehindGate = async ({ app, db, cookies, gate, first, second }: TPostBehindGateOptions) => {
  await addTableCommitGate({ db, key: GATE_KEY, ...gate });
  const held = await holdAdvisoryKey({ db, key: GATE_KEY });

  const firstCall = startTracked(() => postRpc({ app, cookies, ...first }));
  const isFirstHeld = await waitForLockWait({ db, isSettled: firstCall.isSettled });
  const secondCall = startTracked(() => postRpc({ app, cookies, ...second }));
  const isSecondWaiting = await waitForLockWait({ db, isSettled: secondCall.isSettled, waiters: 2 });

  await held.commit().execute();

  const firstResponse = await firstCall.result;
  const secondResponse = await secondCall.result;

  return {
    isFirstHeld,
    isSecondWaiting,
    first: { statusCode: firstResponse.statusCode, body: firstResponse.json() },
    second: { statusCode: secondResponse.statusCode, body: secondResponse.json() },
  };
};
