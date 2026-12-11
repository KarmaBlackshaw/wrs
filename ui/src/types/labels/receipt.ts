import type { TReceiptScope } from "@wrs/contract/receipt";

import type { TReceiptAssign } from "@/types/receipt";
import type { TOption } from "@/types/ui";

export const RECEIPT_SCOPE_OPTIONS: TOption<TReceiptScope>[] = [
  { value: "all", label: "All" },
  { value: "personal", label: "Personal" },
  { value: "business", label: "Business" },
];

export const RECEIPT_ASSIGN_OPTIONS: TOption<TReceiptAssign>[] = [
  { value: "personal", label: "Personal" },
  { value: "business", label: "Business" },
];
