import type { TJson, TJsonObject } from "../types.ts";

export const isJsonObject = (value: TJson | undefined): value is TJsonObject => typeof value === "object" && value !== null && !Array.isArray(value);
