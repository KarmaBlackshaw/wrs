import type { TWriteCapture } from "../../support/writes.ts";

const MAIN_STATION = "00000000-0000-4000-8000-500100000001";
const MEALS = "00000000-0000-4000-8000-500200000001";
const LUNCH = "00000000-0000-4000-8000-500200000011";
const DINNER = "00000000-0000-4000-8000-500200000012";
const REIMBURSABLE = "00000000-0000-4000-8000-500300000001";
const NEEDS_REVIEW = "00000000-0000-4000-8000-500300000003";
const MISSING = "00000000-0000-4000-8000-00000000dead";

export const WRITES: TWriteCapture[] = [
  { fixture: "receipts/business-create", user: "owner", fn: "create_receipt_business", args: { body: { name: "[TEST] Spare parts" } } },
  { fixture: "receipts/business-duplicate", user: "owner", fn: "create_receipt_business", args: { body: { name: "Main refilling station" } } },
  { fixture: "receipts/business-too-long", user: "owner", fn: "create_receipt_business", args: { body: { name: "x".repeat(101) } } },
  { fixture: "receipts/business-rename", user: "owner", fn: "update_receipt_business", args: { id: MAIN_STATION, body: { name: "Main station" } } },
  { fixture: "receipts/business-delete", user: "owner", fn: "delete_receipt_business", args: { id: MAIN_STATION } },
  { fixture: "receipts/business-delete-missing", user: "owner", fn: "delete_receipt_business", args: { id: MISSING } },
  { fixture: "receipts/category-create", user: "owner", fn: "create_receipt_category", args: { body: { name: "[TEST] Rent" } } },
  { fixture: "receipts/category-create-sub", user: "owner", fn: "create_receipt_category", args: { body: { name: "[TEST] Snacks", parentId: MEALS } } },
  { fixture: "receipts/category-duplicate", user: "owner", fn: "create_receipt_category", args: { body: { name: "Meals" } } },
  { fixture: "receipts/category-rename", user: "owner", fn: "update_receipt_category", args: { id: LUNCH, body: { name: "Lunch break" } } },
  { fixture: "receipts/category-delete", user: "owner", fn: "delete_receipt_category", args: { id: DINNER } },
  { fixture: "receipts/tag-create", user: "owner", fn: "create_receipt_tag", args: { body: { name: "[TEST] Urgent" } } },
  { fixture: "receipts/tag-duplicate", user: "owner", fn: "create_receipt_tag", args: { body: { name: "Reimbursable" } } },
  { fixture: "receipts/tag-rename", user: "owner", fn: "update_receipt_tag", args: { id: REIMBURSABLE, body: { name: "Refundable" } } },
  { fixture: "receipts/tag-too-long", user: "owner", fn: "create_receipt_tag", args: { body: { name: "x".repeat(51) } } },
  { fixture: "receipts/tag-delete-missing", user: "owner", fn: "delete_receipt_tag", args: { id: MISSING } },
  { fixture: "receipts/category-delete-missing", user: "owner", fn: "delete_receipt_category", args: { id: MISSING } },
  { fixture: "receipts/tag-delete", user: "owner", fn: "delete_receipt_tag", args: { id: NEEDS_REVIEW } },
  {
    fixture: "receipts/create-photo-missing",
    user: "owner",
    fn: "create_receipt",
    args: { body: { fileId: MISSING, merchant: "[TEST] Merchant", date: "2026-12-10", total: 45000, tax: 4821, businessId: MAIN_STATION } },
  },
  { fixture: "receipts/update-missing", user: "owner", fn: "update_receipt", args: { id: MISSING, body: { merchant: "[TEST] Merchant" } } },
  { fixture: "receipts/delete-missing", user: "owner", fn: "delete_receipt", args: { id: MISSING } },
  { fixture: "receipts/file-create-missing-object", user: "owner", fn: "create_file", args: { body: { id: MISSING, originalName: "receipt.png" } } },
];
