import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectMeterReadings } from "./selectMeterReadings.ts";

type TMeterReadingRow = Awaited<ReturnType<ReturnType<typeof selectMeterReadings>["executeTakeFirstOrThrow"]>>;

export const toMeterReading = ({ firstName, lastName, at, createdAt, updatedAt, ...row }: TMeterReadingRow) => ({
  ...row,
  at: at.toISOString(),
  loggedByName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
