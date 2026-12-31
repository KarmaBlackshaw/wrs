import { UUID_PATTERN } from "../constants/parity.ts";

export const findIds = (text: string): string[] => text.match(UUID_PATTERN) ?? [];
