import { z } from "zod";
import type { TFunctionEvidence } from "../../../../parity/types.ts";
import { toError } from "./toError.ts";
import { toRun } from "./toRun.ts";

export const portedEvidence: TFunctionEvidence = {
  fn: "pay",
  requiredCodes: ["not_found"],
  unreadableSites: [],
  raiseSites: [],
  permissions: [],
  unreadablePermissions: [],
  isLocking: true,
  closureHash: "h1",
  hasHandler: true,
  schema: z.object({ name: z.string(), amount: z.int() }).partial(),
  hasArguments: false,
  hasBaseCase: true,
  runs: [
    ...[1, 2, 3].map((n) => toRun({ name: `recorded ${n}` })),
    toRun({ name: "recorded 4", oldOutcome: toError("not_found") }),
    toRun({ name: "written: a", source: "written" }),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => toRun({ name: `access: ${n}`, source: "access" })),
  ],
  recorded: [1, 2, 3, 4].map((n) => ({ name: `recorded ${n}`, grounds: [] })),
  races: [{ name: "automatic", fn: "pay", hasWaited: true, differences: [], notes: [] }],
};
