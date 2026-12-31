import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import type { TJson, TParityCase } from "../types.ts";
import type { TSignature } from "./types.ts";

type TCallOracleOptions = { trx: Transaction<TDatabase>; parityCase: Pick<TParityCase, "fn" | "args">; signature: TSignature };

export const callOracle = async ({ trx, parityCase, signature }: TCallOracleOptions): Promise<TJson> => {
  const { fn } = parityCase;
  const args = structuredClone(parityCase.args);

  const passed = Object.entries(args).map(([name, value]) => {
    const type = signature.args.find((arg) => arg.name === name)?.type;

    if (type == null) {
      throw new Error(`api.${fn} has no argument "${name}".`);
    }

    const parameter = type === "jsonb" && value !== null ? JSON.stringify(value) : value;

    return sql`${sql.id(name)} => ${parameter}::${sql.raw(type)}`;
  });

  const call = sql`${sql.id("api", fn)}(${sql.join(passed)})`;

  if (signature.isVoid) {
    await sql`select ${call}`.execute(trx);

    return null;
  }

  const { result } = await trx.selectNoFrom(sql<TJson>`to_jsonb(${call})`.as("result")).executeTakeFirstOrThrow();

  return result;
};
