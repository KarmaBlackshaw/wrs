export const toStockProductId = (n: number) => `00000000-0000-4000-a900-${String(n).padStart(12, "0")}`;
