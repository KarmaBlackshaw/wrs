import type { TExclusion, TParityReport, TReportInput } from "../types.ts";

type TExclusionInput = Pick<TReportInput, "functions" | "exclusions" | "isFullRun">;

export const checkExclusions = ({ functions, exclusions, isFullRun }: TExclusionInput): TParityReport["exclusions"] => {
  const readProblem = ({ fn, caseName, coveredBy }: TExclusion) => {
    const evidence = functions.find((candidate) => candidate.fn === fn);

    if (!evidence) {
      return isFullRun ? "no such function" : undefined;
    }

    const excluded = evidence.recorded.find(({ name }) => name === caseName);

    if (!excluded) {
      return "no recorded case has this name";
    }

    if (!excluded.hasOwnTriggers) {
      return "only a call recorded under the test's own trigger can be excluded, so this one still runs";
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

  const unlisted = functions.flatMap(({ fn, recorded }) =>
    recorded
      .filter(({ name, hasOwnTriggers }) => hasOwnTriggers && !exclusions.some((exclusion) => exclusion.fn === fn && exclusion.caseName === name))
      .map(({ name }) => ({ fn, caseName: name, reason: "recorded while the test had its own trigger", problem: "not on the exclusion list" }))
  );

  return [...listed, ...unlisted];
};
