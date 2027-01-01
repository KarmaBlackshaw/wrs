export const toStockEntryId = (n: number) => `00000000-0000-4000-aa00-${String(n).padStart(12, "0")}`;
