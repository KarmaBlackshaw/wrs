import { CONTAINER_TYPE_LABEL } from "@wrs/contract/labels/container";
import { sql } from "kysely";
import { toLabel } from "../../../lib/strings/toLabel.ts";
import { selectHoldings } from "../../container/selectHoldings.ts";
import { defineReport } from "../defineReport.ts";

export const containersHeld = defineReport({
  columns: {
    location: { label: "Location", format: "text" },
    type: { label: "Type", format: "text" },
    full: { label: "Full", format: "number" },
    empty: { label: "Empty", format: "number" },
    total: { label: "Total", format: "number" },
  },
  readRows: async ({ trx }, { lastMoment }) => {
    const holdings = await selectHoldings(trx, sql.val(lastMoment)).where("h.locationKind", "<>", "external").execute();

    return holdings.map(({ locationKind, label, containerType, full, empty }) => {
      const isCustomer = locationKind === "customer";

      return {
        location: label,
        type: toLabel(CONTAINER_TYPE_LABEL, containerType),
        full: isCustomer ? null : full,
        empty: isCustomer ? null : empty,
        total: full + empty,
      };
    });
  },
});
