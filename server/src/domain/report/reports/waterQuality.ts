import { selectWaterReadings } from "../../waterReading/selectWaterReadings.ts";
import { toWaterReading } from "../../waterReading/toWaterReading.ts";
import { defineReport } from "../defineReport.ts";

export const waterQuality = defineReport({
  columns: {
    date: { label: "Date", format: "datetime" },
    tds: { label: "TDS", format: "number" },
    ph: { label: "pH", format: "number" },
    outOfRange: { label: "Out of range", format: "text" },
    by: { label: "Logged by", format: "text" },
  },
  readRows: async ({ trx }, { startsAt, endsAt }) => {
    const rows = await selectWaterReadings(trx)
      .where("w.at", ">=", startsAt)
      .where("w.at", "<", endsAt)
      .orderBy("w.at", "desc")
      .orderBy("w.id", "desc")
      .execute();

    return rows.map(toWaterReading).map(({ at, tds, ph, isOutOfRange, loggedByName }) => ({
      date: at,
      tds,
      ph,
      outOfRange: isOutOfRange ? "Yes" : "No",
      by: loggedByName,
    }));
  },
});
