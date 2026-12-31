import { backend } from "@/lib/api/backend";

export function scanReceipt(fileId: string) {
  return backend.scanReceipt(fileId);
}
