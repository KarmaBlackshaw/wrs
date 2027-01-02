import { MANILA_OFFSET_MS } from "../../constants/date.ts";

export const toManilaIsoDate = (at: Date) => new Date(at.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
