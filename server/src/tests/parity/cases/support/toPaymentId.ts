export const toPaymentId = (n: number) => `00000000-0000-4000-a781-${String(n).padStart(12, "0")}`;
