export const toCustomerId = (n: number) => `00000000-0000-4000-a710-${String(n).padStart(12, "0")}`;
