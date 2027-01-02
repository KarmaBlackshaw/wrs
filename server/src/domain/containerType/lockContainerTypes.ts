import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { lockContainerType } from "./lockContainerType.ts";

type TLockContainerTypesOptions = { drawn: readonly string[]; touched: readonly string[] };

export const lockContainerTypes = async (trx: Transaction<TDatabase>, { drawn, touched }: TLockContainerTypesOptions) => {
  const codes = [...new Set([...drawn, ...touched])].toSorted();

  for (const code of codes) {
    if (drawn.includes(code)) {
      await lockContainerType(trx, code);
    } else {
      await trx.selectFrom("container_types").select("code").where("code", "=", code).forKeyShare().execute();
    }
  }
};
