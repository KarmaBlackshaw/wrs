import type { TReceiptScan } from "@wrs/contract/receipt";

import { supabase, unwrapFunction } from "@/lib/api/supabase";

export function scanReceipt(fileId: string): Promise<TReceiptScan> {
  return unwrapFunction(supabase.functions.invoke<TReceiptScan>("scan-receipt", { body: { fileId } }));
}
