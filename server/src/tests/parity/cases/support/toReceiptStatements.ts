import { OWNER_ID } from "../../constants/employees.ts";
import { SETUP_TIME } from "./setupTime.ts";
import { toBusinessId } from "./toBusinessId.ts";
import { toCategoryId } from "./toCategoryId.ts";
import { toReceiptFileId } from "./toReceiptFileId.ts";
import { toReceiptId } from "./toReceiptId.ts";
import { toTagId } from "./toTagId.ts";

export type TReceiptRowOptions = {
  business?: number;
  category?: number;
  tags?: readonly number[];
  merchant?: string;
  date?: string;
  total?: number;
  tax?: number;
  note?: string;
  createdAt?: string;
  createdBy?: string;
};

export const toReceiptStatements = (
  n: number,
  {
    business,
    category,
    tags = [],
    merchant = "Shop",
    date = "2026-01-02",
    total = 100,
    tax = 0,
    note,
    createdAt = SETUP_TIME,
    createdBy = OWNER_ID,
  }: TReceiptRowOptions
) => {
  const businessValue = business == null ? "null" : `'${toBusinessId(business)}'`;
  const categoryValue = category == null ? "null" : `'${toCategoryId(category)}'`;
  const noteValue = note == null ? "null" : `'${note}'`;

  return [
    `insert into public.receipts (id, created_at, updated_at, file_id, business_id, category_id, merchant, receipt_date, total, tax, note, created_by)
    values ('${toReceiptId(n)}', '${createdAt}', '${SETUP_TIME}', '${toReceiptFileId(n)}', ${businessValue}, ${categoryValue}, '${merchant}', '${date}', ${total}, ${tax}, ${noteValue}, '${createdBy}')`,
    ...tags.map((tag) => `insert into public.receipt_tag_links (receipt_id, tag_id) values ('${toReceiptId(n)}', '${toTagId(tag)}')`),
  ];
};
