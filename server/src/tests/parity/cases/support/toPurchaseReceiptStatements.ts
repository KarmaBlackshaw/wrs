import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toPurchaseLineId } from "./toPurchaseLineId.ts";
import { toPurchaseOrderId } from "./toPurchaseOrderId.ts";
import { toSqlText } from "./toSqlText.ts";

type TPurchaseReceiptSetup = {
  order?: number;
  receivedBy?: string;
  notes?: string;
  createdAt?: string;
  lines: readonly { n: number; line: number; qty?: number; unitCost?: number }[];
};

const toReceiptId = (n: number) => `00000000-0000-4000-ae00-${String(n).padStart(12, "0")}`;
const toReceiptLineId = (n: number) => `00000000-0000-4000-af00-${String(n).padStart(12, "0")}`;

export const toPurchaseReceiptStatements = (n: number, { order = 1, receivedBy = OWNER_ID, notes, createdAt = SETUP_TIME, lines }: TPurchaseReceiptSetup) => [
  `insert into public.purchase_receipts (id, created_at, updated_at, purchase_order_id, received_by, notes)
    values ('${toReceiptId(n)}', '${createdAt}', '${createdAt}', '${toPurchaseOrderId(order)}', '${receivedBy}', ${toSqlText(notes)})`,
  ...lines.map(
    ({ n: lineNumber, line, qty = 1, unitCost = 100 }) =>
      `insert into public.purchase_receipt_lines (id, created_at, updated_at, purchase_receipt_id, purchase_order_line_id, qty, unit_cost)
    values ('${toReceiptLineId(lineNumber)}', '${createdAt}', '${createdAt}', '${toReceiptId(n)}', '${toPurchaseLineId(line)}', ${qty}, ${unitCost})`
  ),
];
