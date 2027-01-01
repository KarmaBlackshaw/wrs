export const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export const DEFAULT_RECEIPT_OCR_MODEL = "gemini-4-hydrogen";

export const SCAN_TIMEOUT_MS = 40_000;

export const RECEIPT_PROMPT = [
  "Read this receipt photo and extract four fields.",
  "merchant: the store or business name printed on the receipt.",
  "date: the purchase date as YYYY-MM-DD.",
  "total: the final amount paid, as a plain number without currency symbols or thousands separators.",
  "tax: the VAT or tax amount printed on the receipt, as a plain number, or null when none is printed.",
  "Use null for anything you cannot read clearly. Never guess.",
].join("\n");

export const RECEIPT_SCHEMA = {
  type: "object",
  properties: {
    merchant: { type: ["string", "null"] },
    date: { type: ["string", "null"] },
    total: { type: ["number", "null"] },
    tax: { type: ["number", "null"] },
  },
  required: ["merchant", "date", "total", "tax"],
};
