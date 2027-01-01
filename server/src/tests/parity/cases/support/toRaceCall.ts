import type { TJsonObject, TRaceCall } from "../../types.ts";
import { AS_OWNER } from "./asOwner.ts";

export const toRaceCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, ...AS_OWNER });
