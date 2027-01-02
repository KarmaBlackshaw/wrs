import type { TJson, TRaceCall } from "../../types.ts";
import { COUNTER_NOW } from "./counterNow.ts";

type TMoneyCallOptions = { fn: string; body: TJson; actor: { actorId: string; workspace: string } };

export const toMoneyCall = ({ fn, body, actor }: TMoneyCallOptions): TRaceCall => ({ fn, args: { body }, now: COUNTER_NOW, ...actor });
