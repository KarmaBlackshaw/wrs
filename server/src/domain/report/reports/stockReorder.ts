import { STOCK_STATUS_LABEL } from "@wrs/contract/labels/consumable";
import { stockOnHand } from "../../stock/stockOnHand.ts";
import { stockStatus } from "../../stock/stockStatus.ts";
import { defineReport } from "../defineReport.ts";

export const stockReorder = defineReport({
  columns: {
    item: { label: "Item", format: "text" },
    onHand: { label: "On hand", format: "number" },
    reorderLevel: { label: "Reorder level", format: "number" },
    status: { label: "Status", format: "text" },
  },
  readRows: async ({ trx }, { endsAt }) => {
    const rows = await trx
      .selectFrom("consumables as c")
      .innerJoinLateral(
        (eb) => stockOnHand(eb.ref("c.id"), endsAt).as("stock"),
        (join) => join.onTrue()
      )
      .select((eb) => [
        "c.name",
        "c.unit",
        "c.reorder_level as reorderLevel",
        "stock.onHand",
        stockStatus(eb.ref("stock.onHand"), eb.ref("c.reorder_level")).as("status"),
      ])
      .where("c.created_at", "<", endsAt)
      .orderBy("c.created_at")
      .orderBy("c.id")
      .execute();

    return rows.map(({ name, unit, onHand, reorderLevel, status }) => ({
      item: `${name} (${unit})`,
      onHand,
      reorderLevel,
      status: STOCK_STATUS_LABEL[status],
    }));
  },
});
