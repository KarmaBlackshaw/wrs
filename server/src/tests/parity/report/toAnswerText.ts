import { toCanonicalText } from "../compare/toCanonicalText.ts";
import { TIMESTAMP_PATTERN, UUID_PATTERN } from "../constants/parity.ts";
import type { TJson, TOutcome } from "../types.ts";

export const toAnswerText = (outcome: TOutcome) => {
  const answer: TJson = JSON.parse(JSON.stringify(outcome));
  const ids: string[] = [];

  // New ids and the time of the call differ between two calls that give the same answer.
  return toCanonicalText(answer)
    .replaceAll(TIMESTAMP_PATTERN, "<time>")
    .replaceAll(UUID_PATTERN, (id) => {
      if (!ids.includes(id)) {
        ids.push(id);
      }

      return `<id ${ids.indexOf(id)}>`;
    });
};
