import type { TCustomer } from "@wrs/contract/customer";
import { isEarlyRelease } from "@wrs/contract/rules/isEarlyRelease";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";

export const toReleaseEvent = (customer: Pick<TCustomer, "nextDueOn">, now: Date) =>
  isEarlyRelease(customer, toManilaIsoDate(now)) ? "released_early" : "released";
