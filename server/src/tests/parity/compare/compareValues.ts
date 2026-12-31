import { isJsonObject } from "../build/isJsonObject.ts";
import type { TDifference } from "../types.ts";
import { findReorderedIndex } from "./findReorderedIndex.ts";
import { toCanonicalText } from "./toCanonicalText.ts";
import type { TValueComparison } from "./types.ts";

export const compareValues = ({ path, oracle, node }: TValueComparison): TDifference[] => {
  if (Array.isArray(oracle) && Array.isArray(node)) {
    const reorderedIndex = findReorderedIndex(oracle, node);

    if (reorderedIndex !== -1) {
      return [
        {
          path: `${path}.${reorderedIndex} (list order)`,
          oracle: toCanonicalText(oracle[reorderedIndex] ?? null),
          node: toCanonicalText(node[reorderedIndex] ?? null),
        },
      ];
    }

    const longest = oracle.length > node.length ? oracle : node;

    return longest.flatMap((_, index) => compareValues({ path: `${path}.${index}`, oracle: oracle[index], node: node[index] }));
  }

  if (isJsonObject(oracle) && isJsonObject(node)) {
    const keys = new Set([...Object.keys(oracle), ...Object.keys(node)]);

    return [...keys].flatMap((key) =>
      compareValues({
        path: `${path}.${key}`,
        oracle: Object.hasOwn(oracle, key) ? oracle[key] : undefined,
        node: Object.hasOwn(node, key) ? node[key] : undefined,
      })
    );
  }

  if (oracle === node) {
    return [];
  }

  return [{ path, oracle: oracle === undefined ? "<absent>" : toCanonicalText(oracle), node: node === undefined ? "<absent>" : toCanonicalText(node) }];
};
