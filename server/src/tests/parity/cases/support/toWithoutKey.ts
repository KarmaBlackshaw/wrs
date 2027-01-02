import type { TJsonObject } from "../../types.ts";

export const toWithoutKey = (body: TJsonObject, key: string): TJsonObject => Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));
