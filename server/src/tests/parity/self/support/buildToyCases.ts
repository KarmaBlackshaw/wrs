import { buildCases } from "../../build/buildCases.ts";
import type { TParityCase } from "../../types.ts";
import { toyCases } from "./toyCases.ts";

const STARTED_AT = "2026-06-01T02:00:00.000Z";

const TOY_PERMISSIONS: Record<keyof typeof toyCases, string> = {
  toy_charge: "expenses.manage",
  toy_remove: "inventory.manage",
  toy_list_tied: "inventory.manage",
};

export const buildToyCases = (fn: keyof typeof toyCases): TParityCase[] => {
  const { cases } = buildCases({
    fn,
    recorded: [],
    functionCases: toyCases[fn],
    defaultedArgs: [],
    permissions: [{ code: TOY_PERMISSIONS[fn], workspace: "owner" }],
    startedAt: STARTED_AT,
  });

  return cases;
};
