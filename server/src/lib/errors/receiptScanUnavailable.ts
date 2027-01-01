import { DomainError } from "./domainError.ts";

export const receiptScanUnavailable = (message: string) => new DomainError({ statusCode: 503, code: "receipt.scan_unavailable", message });
