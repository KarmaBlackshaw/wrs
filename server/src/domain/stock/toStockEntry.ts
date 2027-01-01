import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectStockEntries } from "./selectStockEntries.ts";

type TStockEntryRow = Awaited<ReturnType<ReturnType<typeof selectStockEntries>["executeTakeFirstOrThrow"]>>;

export const toStockEntry = ({ firstName, lastName, createdAt, updatedAt, ...row }: TStockEntryRow) => ({
  ...row,
  byName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
