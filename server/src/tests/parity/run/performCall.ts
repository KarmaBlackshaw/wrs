import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { describeError } from "./describeError.ts";
import type { TPerformedCall, TSideCall } from "./types.ts";

const startCall = async ({ trx, call }: { trx: Transaction<TDatabase>; call: TSideCall }) => {
  const { role, settings } = call.session ?? { settings: {} };
  const configs = Object.entries(settings).map(([name, value]) => sql`set_config(${name}, ${value}, true)`);

  const { rows } = await sql<{ transactionTime: string }>`
    select ${sql.join([sql`now()::text as "transactionTime"`, ...configs])}
  `.execute(trx);

  const setRole = role == null ? sql`` : sql`set local role ${sql.id(role)};`;
  await sql`${setRole} savepoint parity_call`.execute(trx);

  const [started] = rows;

  if (!started) {
    throw new Error("The transaction gave no time.");
  }

  return started;
};

export const performCall = async ({ trx, call }: { trx: Transaction<TDatabase>; call: TSideCall }): Promise<TPerformedCall> => {
  const { transactionTime } = await startCall({ trx, call });

  try {
    const result = await call.run(trx);

    return { transactionTime, outcome: { kind: "ok", result } };
  } catch (error) {
    await sql`rollback to savepoint parity_call`.execute(trx);

    return { transactionTime, outcome: { kind: "error", ...call.toError(error) }, failure: describeError(error) };
  }
};
