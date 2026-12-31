import type { TErrorCode } from "@wrs/contract/common";
import type { TExemption, TParityReport, TReportInput } from "../types.ts";
import { readProducedCodes } from "./readProducedCodes.ts";

type TExemptionInput = Pick<TReportInput, "functions" | "exemptions" | "hasProofFile" | "isFullRun">;

const NEVER_EXEMPT: readonly TErrorCode[] = ["unauthorized", "auth.role_not_held", "auth.role_forbidden"];

export const checkExemptions = ({ functions, exemptions, hasProofFile, isFullRun }: TExemptionInput): TParityReport["exemptions"] => {
  const readProblems = ({ fn, code, proof, closureHash }: TExemption) => {
    const evidence = functions.find((candidate) => candidate.fn === fn);

    if (!evidence) {
      return isFullRun ? ["no such function"] : [];
    }

    const checks = [
      {
        isBroken: evidence.closureHash !== closureHash,
        problem: `closureHash is not the hash of the old SQL as it is now: check that the proof holds, then set closureHash to "${evidence.closureHash}"`,
      },
      { isBroken: readProducedCodes(evidence).has(code), problem: "a case produces this code" },
      { isBroken: !evidence.requiredCodes.includes(code), problem: "the function does not require this code" },
      { isBroken: !hasProofFile(proof), problem: "the proof is not an existing path:line" },
      { isBroken: NEVER_EXEMPT.includes(code), problem: "login and permission codes cannot be exempted" },
    ];

    return checks.filter(({ isBroken }) => isBroken).map(({ problem }) => problem);
  };

  return exemptions.map((exemption) => {
    const problems = readProblems(exemption);

    return problems.length === 0 ? { ...exemption } : { ...exemption, problem: problems.join("; ") };
  });
};
