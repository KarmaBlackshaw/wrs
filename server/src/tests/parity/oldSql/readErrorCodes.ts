import type { TOldObject } from "../types.ts";
import { RAISING_FUNCTIONS, readObjectCodes, type TErrorSites } from "./readObjectCodes.ts";

export const readErrorCodes = (closure: readonly TOldObject[]): TErrorSites => {
  const sites = closure.filter(({ kind, name }) => kind === "function" && !RAISING_FUNCTIONS.some((raising) => raising.name === name)).map(readObjectCodes);

  return {
    codes: [...new Set(sites.flatMap(({ codes }) => codes))].sort(),
    unreadableSites: sites.flatMap(({ unreadableSites }) => unreadableSites),
    raiseSites: sites.flatMap(({ raiseSites }) => raiseSites),
  };
};
