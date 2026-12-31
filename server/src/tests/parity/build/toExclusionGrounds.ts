import type { TExclusionReasonKind, TRecording } from "../types.ts";

export const toExclusionGrounds = (recording: TRecording | undefined): TExclusionReasonKind[] => {
  if (!recording) {
    return [];
  }

  const { hasOwnTriggers, hasOrphanLogin, outcome, oldError } = recording;
  const isEmployeeKeyError = outcome.kind === "error" && oldError?.sqlstate === "23503" && oldError.constraint === "employees_id_fkey";

  const ownTrigger: TExclusionReasonKind[] = hasOwnTriggers ? ["own_trigger"] : [];
  const orphanLogin: TExclusionReasonKind[] = hasOrphanLogin && isEmployeeKeyError ? ["orphan_login"] : [];

  return [...ownTrigger, ...orphanLogin];
};
