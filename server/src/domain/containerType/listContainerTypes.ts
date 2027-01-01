import type { TCtx } from "../../lib/context/makeCtx.ts";

export const listContainerTypes = async ({ trx }: TCtx) => {
  const rows = await trx
    .selectFrom("container_types")
    .select(["code", "deliverable", "deposit_amount as depositAmount"])
    .orderBy("code", (order) => order.collate("und-x-icu"))
    .execute();

  return rows;
};
