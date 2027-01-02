import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { insertMovementRow } from "./insertMovementRow.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TFillStationOptions = { db: Kysely<TDatabase>; containerType: string; full?: number; empty?: number };

export const fillStation = async ({ db, containerType, full = 0, empty = 0 }: TFillStationOptions) => {
  const createdBy = await readEmployeeId({ db, username: "owner" });
  const bought = { db, createdBy, type: "purchased", containerType, from: "external", to: "station" } as const;

  if (full > 0) {
    await insertMovementRow({ ...bought, qty: full, isFull: true });
  }

  if (empty > 0) {
    await insertMovementRow({ ...bought, qty: empty, isFull: false });
  }
};
