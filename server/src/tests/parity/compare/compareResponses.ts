import type { TDifference } from "../types.ts";
import { compareValues } from "./compareValues.ts";
import { toCanonicalText } from "./toCanonicalText.ts";
import type { TSide, TSides } from "./types.ts";

const describeSide = ({ kind, response }: TSide) => `${kind} ${toCanonicalText(response)}`;

export const compareResponses = ({ oracle, node }: TSides): TDifference[] => {
  if (oracle.kind !== node.kind) {
    return [{ path: "outcome", oracle: describeSide(oracle), node: describeSide(node) }];
  }

  return compareValues({ path: oracle.kind === "ok" ? "response" : "outcome", oracle: oracle.response, node: node.response });
};
