import type { TExclusion, TExclusionReasonKind, TParityReport, TReportInput } from "../types.ts";

type TExclusionInput = Pick<TReportInput, "functions" | "exclusions" | "isFullRun">;

const MISSING_GROUNDS_PROBLEMS: Record<TExclusionReasonKind, string> = {
  own_trigger: "only a call recorded under the test's own trigger can be excluded, so this one still runs",
  orphan_login: "only a call that failed on employees_id_fkey while a login account had no employee can be excluded for this reason, so this one still runs",
};

export const checkExclusions = ({ functions, exclusions, isFullRun }: TExclusionInput): TParityReport["exclusions"] => {
  const readProblem = ({ fn, caseName, reasonKind, coveredBy }: TExclusion) => {
    const evidence = functions.find((candidate) => candidate.fn === fn);

    if (!evidence) {
      return isFullRun ? "no such function" : undefined;
    }

    const excluded = evidence.recorded.find(({ name }) => name === caseName);

    if (!excluded) {
      return "no recorded case has this name";
    }

    if (!excluded.grounds.includes(reasonKind)) {
      return MISSING_GROUNDS_PROBLEMS[reasonKind];
    }

    const isCovered = evidence.runs.some(
      ({ parityCase, result }) => parityCase.source === "written" && parityCase.name === coveredBy && result?.verdict === "passed"
    );

    return coveredBy == null || isCovered ? undefined : `no written case "${coveredBy}" ran and passed`;
  };

  const listed = exclusions.map((exclusion) => {
    const problem = readProblem(exclusion);

    return problem == null ? { ...exclusion } : { ...exclusion, problem };
  });

  const unlisted = functions.flatMap(({ fn, recorded }): TParityReport["exclusions"] =>
    recorded
      .filter(({ name, grounds }) => grounds.includes("own_trigger") && !exclusions.some((exclusion) => exclusion.fn === fn && exclusion.caseName === name))
      .map(({ name }) => ({
        fn,
        caseName: name,
        reasonKind: "own_trigger",
        reason: "recorded while the test had its own trigger",
        problem: "not on the exclusion list",
      }))
  );

  return [...listed, ...unlisted];
};
