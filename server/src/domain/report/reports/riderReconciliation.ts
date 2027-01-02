import { TRIP_STATUS_LABEL } from "@wrs/contract/labels/trip";
import { toManilaIsoDate } from "../../../lib/dates/toManilaIsoDate.ts";
import { selectTrips } from "../../trip/selectTrips.ts";
import { defineReport } from "../defineReport.ts";

export const riderReconciliation = defineReport({
  columns: {
    date: { label: "Date", format: "date" },
    rider: { label: "Rider", format: "text" },
    status: { label: "Status", format: "text" },
    loaded: { label: "Loaded", format: "number" },
    delivered: { label: "Delivered", format: "number" },
    returnedFull: { label: "Returned full", format: "number" },
    returnedEmpty: { label: "Returned empty", format: "number" },
    expectedCash: { label: "Expected cash", format: "money" },
    cashRemitted: { label: "Cash remitted", format: "money" },
    cashVariance: { label: "Cash variance", format: "money" },
  },
  readRows: async ({ trx }, { startsAt, endsAt }) => {
    const trips = await selectTrips(trx)
      .innerJoinLateral(
        (eb) =>
          eb
            .selectFrom("trip_lines as line")
            .select(({ fn, lit }) => [
              fn.coalesce(fn.sum<number>("line.loaded"), lit(0)).as("loaded"),
              fn.coalesce(fn.sum<number>("line.returned_full"), lit(0)).as("returnedFull"),
              fn.coalesce(fn.sum<number>("line.returned_empty"), lit(0)).as("returnedEmpty"),
            ])
            .whereRef("line.trip_id", "=", "t.id")
            .as("cargo"),
        (join) => join.onTrue()
      )
      .innerJoinLateral(
        (eb) =>
          eb
            .selectFrom("delivery_lines as dropped")
            .innerJoin("deliveries as delivery", "delivery.id", "dropped.delivery_id")
            .select(({ fn, lit }) => fn.coalesce(fn.sum<number>("dropped.qty"), lit(0)).as("delivered"))
            .whereRef("delivery.trip_id", "=", "t.id")
            .where("delivery.voided_at", "is", null)
            .as("drops"),
        (join) => join.onTrue()
      )
      .select(["cargo.loaded", "cargo.returnedFull", "cargo.returnedEmpty", "drops.delivered"])
      .where("t.loaded_at", ">=", startsAt)
      .where("t.loaded_at", "<", endsAt)
      .orderBy("t.loaded_at", "desc")
      .orderBy("t.id", "desc")
      .execute();

    return trips.map((trip) => ({
      date: toManilaIsoDate(trip.loadedAt),
      rider: trip.riderName,
      status: TRIP_STATUS_LABEL[trip.status],
      loaded: trip.loaded,
      delivered: trip.delivered,
      returnedFull: trip.returnedFull,
      returnedEmpty: trip.returnedEmpty,
      expectedCash: trip.expectedCash,
      cashRemitted: trip.cashRemitted,
      cashVariance: trip.cashVariance,
    }));
  },
});
