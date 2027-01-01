import { isJsonObject } from "../build/isJsonObject.ts";
import type { TJson, TJsonObject, TKeyCondition } from "../types.ts";

export const isConditionMet = ({ args, when }: { args: TJsonObject; when: TKeyCondition | undefined }) =>
  when === undefined || when.path.split(".").reduce<TJson | undefined>((value, key) => (isJsonObject(value) ? value[key] : undefined), args) === when.value;
