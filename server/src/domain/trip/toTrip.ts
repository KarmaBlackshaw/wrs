import type { TTrip } from "@wrs/contract/trip";
import type { selectTrips } from "./selectTrips.ts";

type TTripRow = Awaited<ReturnType<ReturnType<typeof selectTrips>["executeTakeFirstOrThrow"]>>;

export const toTrip = ({ loadedAt, endedAt, returnedAt, reconciledAt, createdAt, updatedAt, ...trip }: TTripRow): TTrip => ({
  ...trip,
  loadedAt: loadedAt.toISOString(),
  endedAt: endedAt?.toISOString() ?? null,
  returnedAt: returnedAt?.toISOString() ?? null,
  reconciledAt: reconciledAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
