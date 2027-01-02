export const toShortageId = (n: number) => `00000000-0000-4000-b551-${String(n).padStart(12, "0")}`;
