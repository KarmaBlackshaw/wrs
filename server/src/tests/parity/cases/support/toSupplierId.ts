export const toSupplierId = (n: number) => `00000000-0000-4000-ab00-${String(n).padStart(12, "0")}`;
