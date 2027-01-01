import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TReceiptRows } from "./filterReceipts.ts";

type TReceiptGroupsOptions = { matches: TReceiptRows; label: "categoryLabel" | "businessName"; emptyLabel: string };

export const readReceiptGroups = (trx: Transaction<TDatabase>, { matches, label, emptyLabel }: TReceiptGroupsOptions) =>
  trx
    .selectFrom(matches.as("filtered"))
    .select((eb) => [
      eb.fn.coalesce(`filtered.${label}`, eb.val(emptyLabel)).as("label"),
      eb.fn.countAll<number>().as("count"),
      eb.fn.sum<number>("filtered.total").as("total"),
    ])
    .groupBy("label")
    .orderBy("total", "desc")
    .orderBy("label")
    .execute();
