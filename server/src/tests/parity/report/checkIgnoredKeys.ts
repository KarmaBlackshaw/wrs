import { findUndeclaredKeys } from "../build/findUndeclaredKeys.ts";
import type { TIgnoredKey, TParityReport, TReportInput } from "../types.ts";
import { hasKeyPath } from "./hasKeyPath.ts";
import { isConditionMet } from "./isConditionMet.ts";

type TIgnoredKeyInput = Pick<TReportInput, "functions" | "ignoredKeys" | "isFullRun">;

export const checkIgnoredKeys = ({ functions, ignoredKeys, isFullRun }: TIgnoredKeyInput): TParityReport["ignoredKeys"] => {
  const readProblems = ({ fn, path, when, closureHash }: TIgnoredKey) => {
    const evidence = functions.find((candidate) => candidate.fn === fn);

    if (!evidence) {
      return isFullRun ? ["no such function"] : [];
    }

    const { schema, runs } = evidence;

    const sending = runs.filter(
      ({ parityCase: { source, args }, oldOutcome }) =>
        source === "recorded" && oldOutcome?.kind === "ok" && isConditionMet({ args, when }) && hasKeyPath(args, path.split("."))
    );
    const isDeclared = schema != null && !sending.some(({ parityCase: { args } }) => findUndeclaredKeys({ schema, args }).includes(path));
    const condition = when ? ` with ${when.path} ${JSON.stringify(when.value)}` : "";

    const checks = [
      { isBroken: sending.length === 0, problem: `no recorded call that the old function accepts sends this key${condition}` },
      { isBroken: sending.length > 0 && isDeclared, problem: "args declares this key for these calls" },
      {
        isBroken: evidence.closureHash !== closureHash,
        problem: `closureHash is not the hash of the old SQL as it is now: check that it still ignores the key, then set closureHash to "${evidence.closureHash}"`,
      },
    ];

    return checks.filter(({ isBroken }) => isBroken).map(({ problem }) => problem);
  };

  return ignoredKeys.map((ignoredKey) => {
    const problems = readProblems(ignoredKey);

    return problems.length === 0 ? { ...ignoredKey } : { ...ignoredKey, problem: problems.join("; ") };
  });
};
