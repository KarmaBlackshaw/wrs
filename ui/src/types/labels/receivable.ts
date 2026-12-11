import type { TAttachmentRecordType } from "@wrs/contract/attachment";
import type { TLedgerRefType } from "@wrs/contract/receivable";

export { LEDGER_KIND_LABEL } from "@wrs/contract/labels/receivable";

export const LEDGER_ATTACHMENT_RECORD_TYPE: Record<TLedgerRefType, TAttachmentRecordType> = {
  delivery: "delivery",
  walk_in_sale: "walk_in_sale",
  payment: "payment",
  adjustment: "credit_adjustment",
};
