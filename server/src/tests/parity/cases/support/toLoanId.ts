export const toLoanId = (n: number) => `00000000-0000-4000-b500-${String(n).padStart(12, "0")}`;
