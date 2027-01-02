export const toPayRunId = (n: number) => `00000000-0000-4000-b550-${String(n).padStart(12, "0")}`;
