import type { TWrittenCase } from "../../types.ts";
import { AS_OWNER } from "./asOwner.ts";

export const toSearchCases = ({ setup }: { setup: readonly string[] }): TWrittenCase[] => {
  const toCase = (name: string, q: string) => ({ name, args: { query: { q } }, setup, ...AS_OWNER });

  return [
    toCase("search without the accent finds the accented name", "nino"),
    toCase("search with an accent and capitals finds the plain name", "NIÑO"),
    toCase("search for a percent sign finds only the name with one", "%"),
    toCase("search for an underscore finds only the name with one", "_"),
    toCase("search for a backslash finds only the name with one", "\\"),
    toCase("search that nothing matches", "zzz"),
  ];
};
