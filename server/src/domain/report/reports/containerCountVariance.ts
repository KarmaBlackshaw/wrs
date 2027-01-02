import { CONTAINER_TYPE_LABEL } from "@wrs/contract/labels/container";
import { toLabel } from "../../../lib/strings/toLabel.ts";
import { selectCounts } from "../../container/selectCounts.ts";
import { defineReport } from "../defineReport.ts";

export const containerCountVariance = defineReport({
  columns: {
    date: { label: "Date", format: "date" },
    type: { label: "Type", format: "text" },
    countedFull: { label: "Counted full", format: "number" },
    expectedFull: { label: "Expected full", format: "number" },
    varianceFull: { label: "Variance full", format: "number" },
    countedEmpty: { label: "Counted empty", format: "number" },
    expectedEmpty: { label: "Expected empty", format: "number" },
    varianceEmpty: { label: "Variance empty", format: "number" },
  },
  readRows: async ({ trx }, { from, to }) => {
    const counts = await selectCounts(trx)
      .where("k.date", ">=", from)
      .where("k.date", "<=", to)
      .orderBy("k.date", "desc")
      .orderBy("k.container_type")
      .orderBy("k.id")
      .execute();

    return counts.map((count) => ({
      date: count.date,
      type: toLabel(CONTAINER_TYPE_LABEL, count.containerType),
      countedFull: count.full,
      expectedFull: count.expectedFull,
      varianceFull: count.varianceFull,
      countedEmpty: count.empty,
      expectedEmpty: count.expectedEmpty,
      varianceEmpty: count.varianceEmpty,
    }));
  },
});
