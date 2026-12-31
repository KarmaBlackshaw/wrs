import type { TFunctionEvidence } from "../types.ts";
import { toAnswerText } from "./toAnswerText.ts";

export const readUndecidedPermissions = ({ permissions, runs }: Pick<TFunctionEvidence, "permissions" | "runs">): string[] => {
  const answers = new Map(runs.flatMap(({ parityCase, oldOutcome }) => (oldOutcome ? [[parityCase.name, toAnswerText(oldOutcome)] as const] : [])));

  const decided = new Set(
    runs.flatMap(({ parityCase: { name, permission } }) => {
      const before = answers.get(permission?.origin ?? "");
      const after = answers.get(name);

      return permission?.kept === "all but" && before != null && after != null && before !== after ? [permission.code] : [];
    })
  );

  return permissions.map(({ code }) => code).filter((code) => !decided.has(code));
};
