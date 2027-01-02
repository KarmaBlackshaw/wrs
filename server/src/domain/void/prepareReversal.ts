import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import type { TVoidRef } from "./lockVoidRecord.ts";
import type { TVoidTarget } from "./lockVoidTarget.ts";
import { pickDepositDrawers } from "./pickDepositDrawers.ts";
import { pickRecordRefund } from "./pickRecordRefund.ts";
import { readReversalRows } from "./readReversalRows.ts";

export type TVoidReversal = Awaited<ReturnType<typeof prepareReversal>>;

export const prepareReversal = async (
  trx: Transaction<TDatabase>,
  { refType, refId, target, requestedBy }: TVoidRef & { target: TVoidTarget; requestedBy: string }
) => {
  const { movements, stockEntries, deposits } = await readReversalRows(trx, { refType, refId });
  const depositRefunds = await pickDepositDrawers(trx, { deposits, target, requestedBy });
  const refund = await pickRecordRefund(trx, { target, requestedBy });
  const rows = [...movements, ...deposits];
  const customerIds = [...new Set(rows.flatMap(({ customerId }) => customerId ?? []))];

  if (customerIds.length > 0) {
    await trx.selectFrom("customers").select("id").where("id", "in", customerIds).orderBy("id").forKeyShare().execute();
  }

  await lockContainerTypes(trx, { drawn: [], touched: rows.map(({ containerType }) => containerType) });

  return { movements, stockEntries, deposits: depositRefunds, refund };
};
