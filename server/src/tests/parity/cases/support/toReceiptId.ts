export const toReceiptId = (n: number) => `00000000-0000-4000-a440-${String(n).padStart(12, "0")}`;
