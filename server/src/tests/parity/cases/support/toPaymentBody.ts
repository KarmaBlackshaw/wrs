import type { TJsonObject } from "../../types.ts";
import { toCustomerId } from "./toCustomerId.ts";

export const toPaymentBody = (changes: TJsonObject = {}): TJsonObject => ({ customerId: toCustomerId(1), amount: 400, method: "cash", ...changes });
