export const toShortageId = (n: number) => `00000000-0000-4000-a761-${String(n).padStart(12, "0")}`;
