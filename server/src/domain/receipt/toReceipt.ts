import type { TReceipt } from "@wrs/contract/receipt";
import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectReceipts } from "./selectReceipts.ts";

type TReceiptRow = Awaited<ReturnType<ReturnType<typeof selectReceipts>["executeTakeFirstOrThrow"]>>;

export const toReceipt = ({ firstName, lastName, createdAt, updatedAt, ...receipt }: TReceiptRow): TReceipt => ({
  ...receipt,
  createdByName: toFullName({ firstName, lastName }),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
