import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectWaterReadings } from "./selectWaterReadings.ts";

type TWaterReadingRow = Awaited<ReturnType<ReturnType<typeof selectWaterReadings>["executeTakeFirstOrThrow"]>>;

export const toWaterReading = ({ firstName, lastName, at, createdAt, updatedAt, ...row }: TWaterReadingRow) => ({
  ...row,
  at: at.toISOString(),
  loggedByName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
