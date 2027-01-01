const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export const toManilaIsoDate = (at: Date) => new Date(at.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
