export const toReason = (error: unknown) => (error instanceof Error ? error.message : String(error));
