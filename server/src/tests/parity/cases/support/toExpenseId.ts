export const toExpenseId = (n: number) => `00000000-0000-4000-b300-${String(n).padStart(12, "0")}`;
