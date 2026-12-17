import type { TWriteCapture } from "../../support/writes.ts";

const ORDERED_PO = "00000000-0000-4000-8000-003700000001";

const SEEDED_LAB_FILE = "00000000-0000-4000-8000-003400000002";

const UNKNOWN_FILE = "00000000-0000-4000-8000-00ff00000001";

const UNKNOWN_ATTACHMENT = "00000000-0000-4000-8000-00ff00000002";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "attachments/create-pdf-owner",
    user: "owner",
    fn: "create_attachment",
    args: { body: { recordType: "purchase_order", recordId: ORDERED_PO, fileId: SEEDED_LAB_FILE } },
  },
  {
    fixture: "attachments/create-missing-file-owner",
    user: "owner",
    fn: "create_attachment",
    args: { body: { recordType: "purchase_order", recordId: ORDERED_PO, fileId: UNKNOWN_FILE } },
  },
  { fixture: "attachments/delete-missing-owner", user: "owner", fn: "delete_attachment", args: { id: UNKNOWN_ATTACHMENT } },
];
