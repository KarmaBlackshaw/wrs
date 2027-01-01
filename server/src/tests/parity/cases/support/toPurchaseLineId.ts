export const toPurchaseLineId = (n: number) => `00000000-0000-4000-ad00-${String(n).padStart(12, "0")}`;
